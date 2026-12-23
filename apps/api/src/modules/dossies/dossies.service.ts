import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { Dossie, NivelAcesso, Role } from '@ged/database';
import { assertInteressadoComNome } from '../../common/validators/cpf-cnpj';
import {
  ARQUIVO_STATUS,
  Arquivo,
  Department,
  DOSSIE_STATUS,
  MODO_USO,
  NIVEL_ACESSO,
  ROLE,
} from '@ged/database';
import { IMPEDIMENTO_CLASSIFICACAO } from '@ged/types';
import type { DossiesIndicadoresDto, ImpedimentoClassificacao, JwtPayload } from '@ged/types';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { resolveAccessScope } from '../documents/access-scope';
import { ClassesService } from '../classes/classes.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { hojeComoData } from '../../common/datas/data-civil';
import { USER_PERMISSIONS_SERVICE } from '../../common/guards/permissions.guard';
import type { IPermissionChecker } from '../../common/guards/permissions.guard';
import { assertPodeClassificar } from '../documents/authorization/can-classify';
import {
  DOSSIE_NO_ARQUIVO,
  assertNaoMenosRestritoQueOPai,
  maisRestrito,
} from '../nivel-acesso/nivel-acesso';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import type { AlteracaoNivelAcesso } from '../nivel-acesso/nivel-acesso-cascata.service';
import type {
  IDossieRepository,
  DossieQueryFilter,
  PaginatedDossies,
  CreateDossieData,
  UpdateDossieData,
} from './interfaces/dossie-repository.interface';

export const DOSSIE_REPOSITORY = 'DOSSIE_REPOSITORY';

// Classe é tratada à parte do update simples: trocar a Classe reclassifica os documentos.
export interface UpdateDossieInput extends UpdateDossieData {
  readonly classeId?: string;
  readonly nivelAcesso?: NivelAcesso;
}

export interface DossieAtualizado {
  readonly dossie: Dossie;
  // Itens contidos cujo Nível de acesso subiu junto com o dossiê (para a auditoria).
  readonly alteracoesEmCascata: readonly AlteracaoNivelAcesso[];
}

// Papéis que enxergam todos os dossiês, sem restrição por departamento.
const PRIVILEGED_ROLES: readonly Role[] = [ROLE.SUPER_ADMIN, ROLE.ADMIN];

@Injectable()
export class DossiesService {
  constructor(
    @Inject(DOSSIE_REPOSITORY)
    private readonly dossieRepository: IDossieRepository,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    @InjectRepository(Arquivo)
    private readonly arquivoRepository: Repository<Arquivo>,
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly classesService: ClassesService,
    private readonly nivelAcessoCascata: NivelAcessoCascataService,
    private readonly modoUsoService: ModoUsoService,
    @Inject(USER_PERMISSIONS_SERVICE)
    private readonly permissionChecker: IPermissionChecker,
  ) {}

  private async findArquivo(arquivoId: string): Promise<Arquivo> {
    const arquivo = await this.arquivoRepository.findOne({ where: { id: arquivoId } });
    if (!arquivo) {
      throw new BadRequestException('Arquivo não encontrado');
    }
    return arquivo;
  }

  private async assertArquivoValido(arquivoId: string, departamentoId: string): Promise<Arquivo> {
    const arquivo = await this.findArquivo(arquivoId);
    if (arquivo.departamentoId !== departamentoId) {
      throw new BadRequestException('O arquivo deve pertencer ao mesmo departamento do dossiê');
    }
    if (arquivo.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new BadRequestException('Não é possível vincular dossiês a um arquivo encerrado');
    }
    return arquivo;
  }

  // null = papel privilegiado (sem restrição); caso contrário a lista de departamentoIds
  // vinculados ao usuário (pode ser vazia).
  private async resolveAllowedDepartamentos(
    user: JwtPayload,
  ): Promise<readonly string[] | null> {
    if (PRIVILEGED_ROLES.includes(user.role)) {
      return null;
    }
    const departments = await this.userDepartmentsService.findByUserId(user.sub);
    return departments.map((department) => department.departamentoId);
  }

  private async assertCanAccess(dossie: Dossie, user: JwtPayload): Promise<void> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (allowed === null) {
      return;
    }
    if (!allowed.includes(dossie.departamentoId)) {
      throw new NotFoundException('Dossiê não encontrado');
    }
  }

  async findAll(
    filter: Omit<DossieQueryFilter, 'allowedDepartamentoIds'>,
    user: JwtPayload,
  ): Promise<PaginatedDossies> {
    const filtro = await this.filtroComAcesso(filter, user);
    return filtro
      ? this.dossieRepository.findAll(filtro)
      : { data: [], total: 0, page: filter.page ?? 1, limit: filter.limit ?? 20 };
  }

  // Totais gerais dos filtros da lista (ver DossiesIndicadoresDto): cada um é a contagem do
  // filtro que a lista recebe quando o usuário o escolhe, então um nunca diverge da outra.
  async indicadores(
    filter: Omit<DossieQueryFilter, 'allowedDepartamentoIds'>,
    user: JwtPayload,
  ): Promise<DossiesIndicadoresDto> {
    const filtro = await this.filtroComAcesso(filter, user);
    if (!filtro) return { total: 0, abertos: 0, encerrados: 0, usaClasse: false };
    const { departamentoId, semArquivo, allowedDepartamentoIds } = filtro;
    const [abertos, encerrados, comClasse] = await Promise.all([
      this.dossieRepository.count({ ...filtro, status: DOSSIE_STATUS.ABERTO }),
      this.dossieRepository.count({ ...filtro, status: DOSSIE_STATUS.ENCERRADO }),
      this.dossieRepository.count({ departamentoId, semArquivo, allowedDepartamentoIds, comClasse: true }),
    ]);
    return { total: abertos + encerrados, abertos, encerrados, usaClasse: comClasse > 0 };
  }

  // Acrescenta aos filtros o escopo de leitura do usuário: lista e indicadores. null = ele não
  // vê nenhum Dossiê com estes filtros (sem departamento, ou num que não é dele).
  private async filtroComAcesso(
    filter: Omit<DossieQueryFilter, 'allowedDepartamentoIds'>,
    user: JwtPayload,
  ): Promise<DossieQueryFilter | null> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (allowed === null) return filter;
    if (allowed.length === 0) return null;
    if (filter.departamentoId && !allowed.includes(filter.departamentoId)) return null;
    return { ...filter, allowedDepartamentoIds: allowed };
  }

  async countDocumentsByDossie(
    dossieIds: readonly string[],
    user: JwtPayload,
  ): Promise<Map<string, number>> {
    const accessScope = await resolveAccessScope(user, this.userDepartmentsService);
    return this.dossieRepository.countDocumentsByDossie(dossieIds, accessScope);
  }

  // `user` omitido só para recarregar um dossiê já validado na mesma operação; leitura e
  // escrita a pedido do usuário sempre passam `user`, e fora do escopo dele dá 404.
  async findOne(id: string, user?: JwtPayload): Promise<Dossie> {
    const dossie = await this.dossieRepository.findById(id);
    if (!dossie) throw new NotFoundException('Dossiê não encontrado');
    if (user) {
      await this.assertCanAccess(dossie, user);
    }
    return dossie;
  }

  async create(data: CreateDossieData, user: JwtPayload): Promise<Dossie> {
    assertInteressadoComNome(data.interessadoNome, data.interessadoDocumento);
    // No RED a Classe é opcional (categoria); no GED a classificação é obrigatória.
    if (!data.classeId && !(await this.modoUsoService.permite([MODO_USO.RED]))) {
      throw new BadRequestException('No modo GED, o Dossiê precisa de uma Classe');
    }
    if (data.nivelAcesso !== undefined && data.nivelAcesso !== NIVEL_ACESSO.RESTRITO) {
      await this.nivelAcessoCascata.assertPodeGerenciar(user);
    }
    const department = await this.departmentRepository.findOne({
      where: { id: data.departamentoId },
    });
    if (!department) {
      throw new BadRequestException('Departamento não encontrado');
    }

    let nivelAcesso = data.nivelAcesso ?? NIVEL_ACESSO.RESTRITO;
    if (data.arquivoId) {
      const arquivo = await this.assertArquivoValido(data.arquivoId, data.departamentoId);
      // Sem nível informado, o dossiê herda o do arquivo quando ele é mais restrito.
      nivelAcesso = data.nivelAcesso ?? maisRestrito(NIVEL_ACESSO.RESTRITO, arquivo.nivelAcesso);
      assertNaoMenosRestritoQueOPai(nivelAcesso, arquivo.nivelAcesso, DOSSIE_NO_ARQUIVO);
    }
    if (data.classeId) {
      // A versão da Temporalidade só é fixada no Dossiê no encerramento.
      await this.classesService.resolverClassificacao(data.classeId, data.departamentoId);
    }

    return this.dossieRepository.create({ ...data, nivelAcesso });
  }

  async update(id: string, data: UpdateDossieInput, user: JwtPayload): Promise<DossieAtualizado> {
    const current = await this.findOne(id, user);
    const { nivelAcesso, classeId, ...dados } = data;
    const reclassificar = classeId !== undefined && classeId !== current.classeId;
    if (reclassificar) {
      await assertPodeClassificar(user, this.permissionChecker);
    }
    assertInteressadoComNome(
      data.interessadoNome !== undefined ? data.interessadoNome : current.interessadoNome,
      data.interessadoDocumento !== undefined
        ? data.interessadoDocumento
        : current.interessadoDocumento,
    );
    const nivelAlvo = nivelAcesso ?? current.nivelAcesso;
    if (nivelAlvo !== current.nivelAcesso) {
      // Antes de qualquer escrita: sem permissão, nada do pedido é aplicado.
      await this.nivelAcessoCascata.assertPodeGerenciar(user);
    }

    const arquivoAlvoId = data.arquivoId !== undefined ? data.arquivoId : current.arquivoId;
    if (arquivoAlvoId !== current.arquivoId || reclassificar) {
      // Classe e Arquivo decidem a versão fixada e a data de início da contagem.
      await this.assertPodeMudarClassificacao(current);
    }
    if (arquivoAlvoId) {
      const arquivo =
        data.arquivoId && data.arquivoId !== current.arquivoId
          ? await this.assertArquivoValido(data.arquivoId, current.departamentoId)
          : await this.findArquivo(arquivoAlvoId);
      assertNaoMenosRestritoQueOPai(nivelAlvo, arquivo.nivelAcesso, DOSSIE_NO_ARQUIVO);
    }

    if (reclassificar) {
      await this.assertSemDocumentoForaDaCorrente(id);
    }
    const classificacao = reclassificar
      ? await this.classesService.resolverClassificacao(classeId, current.departamentoId)
      : null;

    let dossie = current;
    if (classificacao) {
      await this.dossieRepository.reclassificar(
        id,
        classificacao.classeId,
        classificacao.temporalidadeId,
      );
    }
    if (Object.values(dados).some((value) => value !== undefined)) {
      dossie = await this.dossieRepository.update(id, dados);
    } else if (classificacao) {
      dossie = await this.findOne(id);
    }

    if (nivelAlvo === current.nivelAcesso) {
      return { dossie, alteracoesEmCascata: [] };
    }
    const alteracoesEmCascata = await this.nivelAcessoCascata.aplicarAoDossie(id, nivelAlvo, user);
    return { dossie: await this.findOne(id), alteracoesEmCascata };
  }

  // Encerrar inicia a contagem por ENCERRAMENTO_DOSSIE e fixa a versão vigente da
  // Temporalidade da Classe no Dossiê e nos seus documentos da Fase Corrente.
  async encerrar(id: string, user: JwtPayload): Promise<Dossie> {
    const current = await this.findOne(id, user);
    if (current.status === DOSSIE_STATUS.ENCERRADO) {
      throw new ConflictException('Dossiê já está encerrado');
    }
    await this.assertArquivoAberto(current);
    const temporalidadeId = current.classeId
      ? await this.classesService.temporalidadeVigente(current.classeId)
      : null;
    return this.dossieRepository.encerrar(id, { dataEncerramento: hojeComoData(), temporalidadeId });
  }

  // Reabrir cancela a contagem; só vale enquanto todos os documentos estão na Corrente.
  async reabrir(id: string, user: JwtPayload): Promise<Dossie> {
    const current = await this.findOne(id, user);
    if (current.status === DOSSIE_STATUS.ABERTO) {
      throw new ConflictException('Dossiê já está aberto');
    }
    await this.assertArquivoAberto(current);
    if (await this.dossieRepository.temDocumentoForaDaFaseCorrente(id)) {
      throw new ConflictException(
        'Só é possível reabrir o Dossiê com todos os documentos na Fase Corrente',
      );
    }
    return this.dossieRepository.reabrir(id);
  }

  // Num Arquivo encerrado, o encerramento do Arquivo vale para o Dossiê: encerrar ou
  // reabrir só o Dossiê exige reabrir o Arquivo antes.
  private async assertArquivoAberto(dossie: Dossie): Promise<void> {
    if (!dossie.arquivoId) return;
    const arquivo = await this.findArquivo(dossie.arquivoId);
    if (arquivo.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Dossiê em Arquivo encerrado: reabra o Arquivo antes');
    }
  }

  private async assertPodeMudarClassificacao(dossie: Dossie): Promise<void> {
    if (dossie.status === DOSSIE_STATUS.ENCERRADO) {
      throw new ConflictException('Dossiê encerrado: reabra o Dossiê para mudar Classe ou Arquivo');
    }
    await this.assertArquivoAberto(dossie);
  }

  // Reclassificar refixaria a Temporalidade de documentos já transferidos ou recolhidos.
  private async assertSemDocumentoForaDaCorrente(id: string): Promise<void> {
    if (await this.dossieRepository.temDocumentoForaDaFaseCorrente(id)) {
      throw new ConflictException(
        'Dossiê com documento fora da Fase Corrente não pode mudar de Classe',
      );
    }
  }

  // Validação de um Dossiê da fila antes da classificação em lote: as mesmas regras de
  // trocar a Classe no update (aberto, Arquivo aberto, documentos na Corrente).
  async assertPodeReceberClasse(dossie: Dossie): Promise<void> {
    await this.assertPodeMudarClassificacao(dossie);
    await this.assertSemDocumentoForaDaCorrente(dossie.id);
  }

  // O que `assertPodeReceberClasse` recusaria em cada Dossiê, para a fila dizer antes. Sem
  // entrada no mapa = pode receber Classe.
  async impedimentosDeClassificacao(
    dossies: readonly Dossie[],
  ): Promise<ReadonlyMap<string, ImpedimentoClassificacao>> {
    const arquivoIds = dossies.flatMap(({ arquivoId }) => (arquivoId === null ? [] : [arquivoId]));
    const encerrados =
      arquivoIds.length === 0
        ? []
        : await this.arquivoRepository.find({
            where: { id: In(arquivoIds), status: ARQUIVO_STATUS.ENCERRADO },
            select: { id: true },
          });
    const arquivosEncerrados = new Set(encerrados.map(({ id }) => id));

    const impedimentos = await Promise.all(
      dossies.map(async (dossie): Promise<ImpedimentoClassificacao | null> => {
        if (dossie.status === DOSSIE_STATUS.ENCERRADO) {
          return IMPEDIMENTO_CLASSIFICACAO.DOSSIE_ENCERRADO;
        }
        if (dossie.arquivoId !== null && arquivosEncerrados.has(dossie.arquivoId)) {
          return IMPEDIMENTO_CLASSIFICACAO.ARQUIVO_ENCERRADO;
        }
        return (await this.dossieRepository.temDocumentoForaDaFaseCorrente(dossie.id))
          ? IMPEDIMENTO_CLASSIFICACAO.FORA_DA_CORRENTE
          : null;
      }),
    );
    return new Map(
      dossies.flatMap(({ id }, indice) => {
        const impedimento = impedimentos[indice];
        return impedimento ? [[id, impedimento] as const] : [];
      }),
    );
  }

  // Os documentos saem do Dossiê (FK SET NULL) e voltam à fila Classificar documentos, sem
  // a Temporalidade que vinha dele. Documento já transferido ou recolhido não volta: 409.
  async remove(id: string, user: JwtPayload): Promise<void> {
    const dossie = await this.findOne(id, user);
    if (await this.dossieRepository.temDocumentoForaDaFaseCorrente(id)) {
      throw new ConflictException(
        'Dossiê com documento fora da Fase Corrente não pode ser excluído',
      );
    }
    return this.dossieRepository.delete(id, dossie.classeId === null ? null : hojeComoData());
  }
}
