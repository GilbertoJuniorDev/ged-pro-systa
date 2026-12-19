import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  Department,
  Document,
  DOCUMENT_FASE,
  Dossie,
  MODO_USO,
  NIVEL_ACESSO,
  type OrigemDocumento,
} from '@ged/database';
import { DOCUMENTO_NO_DOSSIE, assertNaoMenosRestritoQueOPai } from '../../nivel-acesso/nivel-acesso';
import type { JwtPayload } from '@ged/types';
import { STORAGE_SERVICE } from '../../storage/interfaces/storage.interface';
import type { IStorageService, SavedFile } from '../../storage/interfaces/storage.interface';
import {
  DOCUMENT_RELATIONS,
  DOCUMENT_REPOSITORY,
} from '../interfaces/document-repository.interface';
import type { IDocumentRepository } from '../interfaces/document-repository.interface';
import { ApplyDocumentConfidentialityUseCase } from './apply-document-confidentiality.use-case';
import { ClassesService } from '../../classes/classes.service';
import { ModoUsoService } from '../../modo-uso/modo-uso.service';
import { TiposDocumentaisService } from '../../tipos-documentais/tipos-documentais.service';
import { assertDossieRecebeDocumentos, temporalidadeDoDossie } from '../temporalidade-do-dossie';
import { anoDoProtocolo, formatarNumeroProtocolo } from '../protocolo/numero-protocolo';
import { dataCivil, hojeComoData } from '../../../common/datas/data-civil';
import { validadeComoData } from '../validade';
import { hashSha256 } from '../protocolo/hash-conteudo';
import { PROTOCOLO_REPOSITORY } from '../protocolo/protocolo.repository';
import type { IProtocoloRepository } from '../protocolo/protocolo.repository';

// Input shape for this use-case: raw fields coming straight off CreateDocumentDto
// (multipart text fields, so `validade` is still an ISO date string here, not a Date).
// Deliberately named differently from the repository's CreateDocumentData (which takes
// a Date for validade and includes the derived fase/arquivo fields) to avoid confusing
// the two shapes.
export interface UploadDocumentData {
  // Optional: upload "só repositório" — sem nome, herda o do arquivo enviado (ver
  // nomeFromFile abaixo).
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly validade?: string | null;
  // Optional here (mirrors CreateDocumentDto, see Task 4) — resolved by
  // ApplyDocumentConfidentialityUseCase below (defaults to RESTRITO when omitted).
  readonly nivelAcesso?: Document['nivelAcesso'];
  // Optional: sem departamento/Classe o documento fica "não classificado" até um
  // PATCH posterior (ver DocumentsService.update, que adota o departamento informado).
  readonly departamentoId?: string;
  // Classe própria — só documento avulso; em Dossiê vale a Classe do Dossiê.
  readonly classeId?: string;
  readonly dossieId?: string | null;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  readonly accessDepartamentoIds?: string[];
  readonly accessUserIds?: string[];
  // 'YYYY-MM-DD'; sem ela vale o dia do Protocolo.
  readonly dataDocumento?: string;
  readonly origem: OrigemDocumento;
  // Tipo documental ativo da lista cadastrada.
  readonly tipoDocumentalId: string;
  readonly interessadoNome?: string;
  // CPF/CNPJ só com dígitos (normalizado no DTO).
  readonly interessadoDocumento?: string;
  readonly actingUser: JwtPayload;
}

const NOME_MAX_LENGTH = 200;

// Sem `nome` explícito o documento herda o nome do arquivo enviado (sem extensão),
// mantendo `documents.nome` NOT NULL e a busca/ordenação por nome intactas.
function nomeFromFile(originalName: string): string {
  const semExtensao = originalName.replace(/\.[^./\\]+$/, '').trim();
  const base = semExtensao.length >= 2 ? semExtensao : originalName.trim();
  return base.slice(0, NOME_MAX_LENGTH);
}

@Injectable()
export class UploadDocumentUseCase {
  constructor(
    @Inject(DOCUMENT_REPOSITORY)
    private readonly documentRepository: IDocumentRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(Dossie)
    private readonly dossieRepo: Repository<Dossie>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly applyConfidentiality: ApplyDocumentConfidentialityUseCase,
    private readonly classesService: ClassesService,
    @Inject(PROTOCOLO_REPOSITORY)
    private readonly protocoloRepository: IProtocoloRepository,
    private readonly modoUsoService: ModoUsoService,
    private readonly tiposDocumentaisService: TiposDocumentaisService,
  ) {}

  async execute(data: UploadDocumentData, file: Express.Multer.File): Promise<Document> {
    const departamentoId = data.departamentoId ?? null;
    const classeId = data.classeId ?? null;

    // Uma Classe sem departamento fecharia o buraco do guard de escopo em
    // DocumentsService.upload() (que só valida departamentoId quando presente), e sem
    // departamento não há como checar a restrição de departamentos da Classe.
    if (classeId !== null && departamentoId === null) {
      throw new BadRequestException('Informe o departamento ao classificar o documento');
    }

    if (classeId !== null && data.dossieId) {
      throw new BadRequestException('Documento em Dossiê usa a Classe do Dossiê');
    }

    // No RED a Classe é opcional (categoria); no GED o avulso precisa dela. Documento em
    // Dossiê usa a Classe do Dossiê (que, sem Classe, está na fila Classificar documentos).
    if (classeId === null && !data.dossieId && !(await this.modoUsoService.permite([MODO_USO.RED]))) {
      throw new BadRequestException('No modo GED, o Documento avulso precisa de uma Classe');
    }

    if (data.dossieId && departamentoId === null) {
      throw new BadRequestException('Informe o departamento ao vincular o documento a um dossiê');
    }

    await this.tiposDocumentaisService.assertSelecionavel(data.tipoDocumentalId);

    if (departamentoId !== null) {
      const departamento = await this.departmentRepo.findOne({ where: { id: departamentoId } });
      if (!departamento) {
        throw new BadRequestException('Departamento não encontrado');
      }
    }

    // Classe própria (avulso) ou a do Dossiê; em ambos os casos a versão da Temporalidade
    // aplicada fica fixada no Documento.
    let classificacao: { classeId: string | null; temporalidadeId: string | null } = {
      classeId: null,
      temporalidadeId: null,
    };
    if (classeId !== null && departamentoId !== null) {
      classificacao = await this.classesService.resolverClassificacao(classeId, departamentoId);
    }

    if (data.dossieId) {
      const dossie = await this.dossieRepo.findOne({ where: { id: data.dossieId } });
      if (!dossie) {
        throw new BadRequestException('Dossiê não encontrado');
      }
      if (dossie.departamentoId !== departamentoId) {
        throw new BadRequestException(
          'O dossiê deve pertencer ao mesmo departamento do documento',
        );
      }
      assertDossieRecebeDocumentos(dossie);
      assertNaoMenosRestritoQueOPai(
        data.nivelAcesso ?? NIVEL_ACESSO.RESTRITO,
        dossie.nivelAcesso,
        DOCUMENTO_NO_DOSSIE,
      );
      classificacao = {
        classeId: null,
        temporalidadeId: await temporalidadeDoDossie(dossie, this.classesService),
      };
    }

    // Hash do Conteúdo recebido, antes de ir ao Storage: é o que o usuário protocolou.
    const hash = hashSha256(file.buffer);
    const saved = await this.saveToStorage(file);

    try {
      return await this.dataSource.transaction(async (manager) => {
        const protocoladoEm = new Date();
        const ano = anoDoProtocolo(protocoladoEm);
        const sequencia = await this.protocoloRepository.proximaSequencia(ano, manager);
        const created = manager.create(Document, {
          nome: data.nome?.trim() ? data.nome.trim() : nomeFromFile(file.originalname),
          descricao: data.descricao ?? null,
          validade: validadeComoData(data.validade),
          nivelAcesso: 'RESTRITO', // valor provisório, resolvido pelo use-case abaixo
          departamentoId,
          classeId: classificacao.classeId,
          temporalidadeId: classificacao.temporalidadeId,
          dossieId: data.dossieId ?? null,
          fase: DOCUMENT_FASE.CORRENTE,
          faseDesde: hojeComoData(protocoladoEm),
          numeroProtocolo: formatarNumeroProtocolo(ano, sequencia),
          hashSha256: hash,
          dataDocumento: data.dataDocumento
            ? dataCivil(data.dataDocumento)
            : hojeComoData(protocoladoEm),
          origem: data.origem,
          tipoDocumentalId: data.tipoDocumentalId,
          interessadoNome: data.interessadoNome?.trim() ? data.interessadoNome.trim() : null,
          interessadoDocumento: data.interessadoDocumento ?? null,
          arquivoNome: file.originalname,
          arquivoChave: saved.chave,
          arquivoMimeType: file.mimetype,
          arquivoTamanho: saved.tamanho,
          destaque: data.destaque ?? false,
          exigeCadastro: data.exigeCadastro ?? false,
          criadoPor: data.actingUser.sub,
        });
        const savedDocument = await manager.save(Document, created);

        const { nivelAcesso } = await this.applyConfidentiality.execute(
          {
            documentId: savedDocument.id,
            requestedNivelAcesso: data.nivelAcesso,
            requestedAccessDepartamentoIds: data.accessDepartamentoIds,
            requestedAccessUserIds: data.accessUserIds,
            actingUser: data.actingUser,
          },
          manager,
        );
        await manager.update(Document, savedDocument.id, { nivelAcesso });

        return manager.findOneOrFail(Document, {
          where: { id: savedDocument.id },
          relations: DOCUMENT_RELATIONS,
        });
      });
    } catch (error) {
      await this.storageService.delete(saved.chave);
      throw error;
    }
  }

  // Falha do Storage (rede, credencial, bucket) não vira 500 genérico: o usuário
  // recebe uma mensagem clara; a causa original segue no `cause` para o error log.
  private async saveToStorage(file: Express.Multer.File): Promise<SavedFile> {
    try {
      return await this.storageService.save({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      });
    } catch (error) {
      throw new ServiceUnavailableException('Storage indisponível, tente novamente', {
        cause: error,
      });
    }
  }
}
