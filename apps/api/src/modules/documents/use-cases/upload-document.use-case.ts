import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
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
import type { DepartamentoAdicionalInput, JwtPayload } from '@ged/types';
import { nomeDoDocumentoPeloFicheiro } from '@ged/utils';
import { STORAGE_SERVICE } from '../../storage/interfaces/storage.interface';
import type { IStorageService } from '../../storage/interfaces/storage.interface';
import { exigirStorage } from '../../storage/storage-indisponivel';
import {
  DOCUMENT_RELATIONS,
  DOCUMENT_REPOSITORY,
} from '../interfaces/document-repository.interface';
import type { IDocumentRepository } from '../interfaces/document-repository.interface';
import { ApplyDocumentConfidentialityUseCase } from './apply-document-confidentiality.use-case';
import { ClassesService } from '../../classes/classes.service';
import { ModoUsoService } from '../../modo-uso/modo-uso.service';
import { TiposDocumentaisService } from '../../tipos-documentais/tipos-documentais.service';
import { ContaAtualService } from '../../acesso/conta-atual.service';
import { dossieDeDestino } from '../dossie-de-destino';
import { temporalidadeDoDossie } from '../temporalidade-do-dossie';
import { anoDoProtocolo, formatarNumeroProtocolo } from '../protocolo/numero-protocolo';
import { dataCivil, hojeComoData } from '../../../common/datas/data-civil';
import { validadeComoData } from '../validade';
import { assertConteudoDoTipoDeclarado } from '../tipo-do-conteudo';
import { hashSha256 } from '../protocolo/hash-conteudo';
import { idDoEnvio } from '../protocolo/id-do-envio';
import { PROTOCOLO_REPOSITORY } from '../protocolo/protocolo.repository';
import type { IProtocoloRepository } from '../protocolo/protocolo.repository';

// Input shape for this use-case: raw fields coming straight off CreateDocumentDto
// (multipart text fields, so `validade` is still an ISO date string here, not a Date).
// Deliberately named differently from the repository's CreateDocumentData (which takes
// a Date for validade and includes the derived fase/arquivo fields) to avoid confusing
// the two shapes.
export interface UploadDocumentData {
  // Ver CreateDocumentDto.
  readonly envioId?: string;
  // Optional: upload "só repositório" — sem nome, herda o do arquivo enviado (ver
  // nomeDoDocumentoPeloFicheiro).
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
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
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

/** `jaRegistrado`: o mesmo envio já tinha criado este Documento, e nada foi gravado agora. */
export interface DocumentoProtocolado {
  readonly document: Document;
  readonly jaRegistrado: boolean;
}

/** Desfaz a transação de um envio que outro, simultâneo e idêntico, acabou de registrar. */
class EnvioRepetidoError extends Error {}

@Injectable()
export class UploadDocumentUseCase {
  private readonly logger = new Logger(UploadDocumentUseCase.name);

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
    private readonly contaAtual: ContaAtualService,
  ) {}

  async execute(
    data: UploadDocumentData,
    file: Express.Multer.File,
  ): Promise<DocumentoProtocolado> {
    // Hash do Conteúdo recebido, antes de ir ao Storage: é o que o usuário protocolou.
    const hash = hashSha256(file.buffer);
    const id = data.envioId ? idDoEnvio(data.envioId, data.actingUser.sub) : null;
    // Antes das outras regras: o que já foi registrado não volta a ser validado.
    const anterior = id ? await this.registradoAntes(id, hash) : null;
    if (anterior) return { document: anterior, jaRegistrado: true };

    assertConteudoDoTipoDeclarado(file.mimetype, file.buffer);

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
      const acesso = await this.contaAtual.acesso(data.actingUser);
      const dossie = await dossieDeDestino(this.dossieRepo, data.dossieId, departamentoId, acesso);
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

    const saved = await exigirStorage(
      this.storageService.save({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      }),
    );

    try {
      const document = await this.dataSource.transaction(async (manager) => {
        const protocoladoEm = new Date();
        const ano = anoDoProtocolo(protocoladoEm);
        const sequencia = await this.protocoloRepository.proximaSequencia(ano, manager);
        // A sequência trava o ano até o commit: um envio idêntico e simultâneo já terminou aqui.
        if (id && (await manager.findOne(Document, { where: { id } }))) {
          throw new EnvioRepetidoError();
        }
        const created = manager.create(Document, {
          ...(id && { id }),
          nome: data.nome?.trim() ? data.nome.trim() : nomeDoDocumentoPeloFicheiro(file.originalname),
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
            departamentoId,
            nivelAtual: null,
            requestedNivelAcesso: data.nivelAcesso,
            requestedAdicionais: data.departamentosAdicionais,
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
      return { document, jaRegistrado: false };
    } catch (error) {
      await this.descartarConteudo(saved.chave);
      if (id && error instanceof EnvioRepetidoError) {
        const registrado = await this.registradoAntes(id, hash);
        if (registrado) return { document: registrado, jaRegistrado: true };
      }
      throw error;
    }
  }

  // O Documento que este mesmo envio já criou, se a resposta anterior se perdeu. Se quem envia
  // ainda pode vê-lo é DocumentsService.upload que confere.
  private async registradoAntes(id: string, hash: string): Promise<Document | null> {
    const document = await this.documentRepository.findById(id);
    if (document && document.hashSha256 !== hash) {
      throw new ConflictException('Este envio já foi usado por outro documento');
    }
    return document;
  }

  // Nunca lança: quem chamou ainda tem de responder com o erro do Protocolo, ou com o
  // Documento que o mesmo envio já registrou.
  private async descartarConteudo(chave: string): Promise<void> {
    try {
      await this.storageService.delete(chave);
    } catch (error) {
      this.logger.error(
        `Conteúdo órfão no Storage, Chave ${chave}: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
