import { hojeNoFusoDaInstancia } from '@ged/utils';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { Arquivo, NivelAcesso, Role, SuporteArquivo } from '@ged/database';
import { ARQUIVO_STATUS, Department, NIVEL_ACESSO, ROLE, SUPORTE_ARQUIVO } from '@ged/database';
import type { ArquivosIndicadoresDto, JwtPayload } from '@ged/types';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { NIVEIS_CONFIDENCIAIS } from '../nivel-acesso/nivel-acesso';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService } from '../classes/classes.service';
import { EnderecamentoService } from '../enderecamento/enderecamento.service';
import type { AlteracaoNivelAcesso } from '../nivel-acesso/nivel-acesso-cascata.service';
import { CreateArquivoUseCase } from './use-cases/create-arquivo.use-case';
import type {
  FixacaoTemporalidade,
  IArquivoRepository,
  ArquivoQueryFilter,
  DossiesNoArquivo,
  PaginatedArquivos,
  ResponsavelArquivo,
} from './interfaces/arquivo-repository.interface';

export const ARQUIVO_REPOSITORY = 'ARQUIVO_REPOSITORY';

// Papéis que enxergam todos os arquivos, sem restrição por departamento.
const PRIVILEGED_ROLES: readonly Role[] = [ROLE.SUPER_ADMIN, ROLE.ADMIN];

export interface CreateArquivoInput {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  // Ausente = quem cadastra responde pelo Arquivo.
  readonly responsavelId?: string | null;
  // Ausente = hoje.
  readonly dataAbertura?: string;
  readonly departamentoId: string;
  readonly departamentoIds?: readonly string[];
  readonly nivelAcesso?: NivelAcesso;
}

export interface UpdateArquivoInput {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  readonly responsavelId?: string | null;
  readonly dataAbertura?: string;
  readonly departamentoIds?: readonly string[];
  readonly nivelAcesso?: NivelAcesso;
}

export interface ArquivoListFilter extends Omit<ArquivoQueryFilter, 'allowedDepartamentoIds' | 'enderecamentoIds'> {
  // Local do Endereçamento: lista o que está guardado nele e nos sublocais.
  readonly enderecamentoId?: string;
}

export interface ArquivoAtualizado {
  readonly arquivo: Arquivo;
  // Dossiês e documentos cujo Nível de acesso subiu junto com o arquivo (para a auditoria).
  readonly alteracoesEmCascata: readonly AlteracaoNivelAcesso[];
}

@Injectable()
export class ArquivosService {
  constructor(
    @Inject(ARQUIVO_REPOSITORY)
    private readonly arquivoRepository: IArquivoRepository,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly createArquivoUseCase: CreateArquivoUseCase,
    private readonly nivelAcessoCascata: NivelAcessoCascataService,
    private readonly classesService: ClassesService,
    private readonly enderecamentoService: EnderecamentoService,
  ) {}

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

  private async assertCanAccess(arquivo: Arquivo, user: JwtPayload): Promise<void> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (allowed === null) {
      return;
    }
    const vinculados = await this.arquivoRepository.findDepartamentoIds(arquivo.id);
    const escopo = [arquivo.departamentoId, ...vinculados];
    if (!allowed.some((id) => escopo.includes(id))) {
      throw new NotFoundException('Arquivo não encontrado');
    }
  }

  async findAll(listFilter: ArquivoListFilter, user: JwtPayload): Promise<PaginatedArquivos> {
    const filter = await this.filtroComAcesso(listFilter, user);
    return filter
      ? this.arquivoRepository.findAll(filter)
      : { data: [], total: 0, page: listFilter.page ?? 1, limit: listFilter.limit ?? 20 };
  }

  // Totais gerais dos filtros da lista (ver ArquivosIndicadoresDto): cada um é a contagem do
  // filtro que a lista recebe quando o usuário o escolhe, então um nunca diverge da outra.
  async indicadores(listFilter: ArquivoListFilter, user: JwtPayload): Promise<ArquivosIndicadoresDto> {
    const filter = await this.filtroComAcesso(listFilter, user);
    if (!filter) return { total: 0, abertos: 0, encerrados: 0, confidenciais: 0 };
    const [abertos, encerrados, confidenciais] = await Promise.all([
      this.arquivoRepository.count({ ...filter, status: ARQUIVO_STATUS.ABERTO }),
      this.arquivoRepository.count({ ...filter, status: ARQUIVO_STATUS.ENCERRADO }),
      this.arquivoRepository.count({ ...filter, nivelAcesso: NIVEIS_CONFIDENCIAIS }),
    ]);
    return { total: abertos + encerrados, abertos, encerrados, confidenciais };
  }

  // Acrescenta aos filtros o escopo de leitura do usuário: lista e indicadores. null = ele não
  // vê nenhum Arquivo com estes filtros (sem departamento, ou num que não é dele).
  private async filtroComAcesso(
    { enderecamentoId, ...rest }: ArquivoListFilter,
    user: JwtPayload,
  ): Promise<ArquivoQueryFilter | null> {
    const filter: ArquivoQueryFilter = enderecamentoId
      ? { ...rest, enderecamentoIds: await this.enderecamentoService.idsDaSubarvore(enderecamentoId) }
      : rest;
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (allowed === null) return filter;
    if (allowed.length === 0) return null;
    if (filter.departamentoId && !allowed.includes(filter.departamentoId)) return null;
    return { ...filter, allowedDepartamentoIds: allowed };
  }

  // Leitura e escrita passam pelo escopo de departamento: fora dele o Arquivo "não existe".
  async findOne(id: string, user: JwtPayload): Promise<Arquivo> {
    const arquivo = await this.carregar(id);
    await this.assertCanAccess(arquivo, user);
    return arquivo;
  }

  private async carregar(id: string): Promise<Arquivo> {
    const arquivo = await this.arquivoRepository.findById(id);
    if (!arquivo) throw new NotFoundException('Arquivo não encontrado');
    return arquivo;
  }

  // Fora dos papéis privilegiados, só colegas de departamento podem ser responsáveis: a lista
  // de opções não expõe usuários de outros departamentos.
  async findResponsaveisDisponiveis(user: JwtPayload): Promise<ResponsavelArquivo[]> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (allowed !== null && allowed.length === 0) return [];
    return this.arquivoRepository.findResponsaveisDisponiveis(allowed);
  }

  private async assertLocalEResponsavel(
    data: { readonly enderecamentoId?: string | null; readonly responsavelId?: string | null },
    user: JwtPayload,
  ): Promise<void> {
    if (data.enderecamentoId) {
      await this.enderecamentoService.assertExiste(data.enderecamentoId);
    }
    if (!data.responsavelId) return;
    const allowed = await this.resolveAllowedDepartamentos(user);
    const responsavel =
      allowed !== null && allowed.length === 0
        ? null
        : await this.arquivoRepository.findResponsavel(data.responsavelId, allowed);
    if (!responsavel) {
      throw new BadRequestException('Responsável não encontrado, inativo ou fora dos seus departamentos');
    }
  }

  findDepartamentoIds(id: string): Promise<string[]> {
    return this.arquivoRepository.findDepartamentoIds(id);
  }

  findDepartamentoIdsByArquivos(ids: readonly string[]): Promise<Map<string, string[]>> {
    return this.arquivoRepository.findDepartamentoIdsByArquivos(ids);
  }

  // Com departamento, `visiveis` é o total da lista de Dossiês do Arquivo nesse departamento.
  // `temDossies` não muda: Remover depende dos Dossiês de todos.
  async countDossiesByArquivo(
    ids: readonly string[],
    user: JwtPayload,
    departamentoId?: string,
  ): Promise<Map<string, DossiesNoArquivo>> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (departamentoId === undefined) {
      return this.arquivoRepository.countDossiesByArquivo(ids, allowed);
    }
    const temAcesso = allowed === null || allowed.includes(departamentoId);
    return this.arquivoRepository.countDossiesByArquivo(ids, temAcesso ? [departamentoId] : []);
  }

  async create(data: CreateArquivoInput, user: JwtPayload): Promise<Arquivo> {
    if (data.nivelAcesso !== undefined && data.nivelAcesso !== NIVEL_ACESSO.RESTRITO) {
      await this.nivelAcessoCascata.assertPodeGerenciar(user);
    }
    const responsavelId = data.responsavelId === undefined ? user.sub : data.responsavelId;
    await this.assertLocalEResponsavel(
      { enderecamentoId: data.enderecamentoId, responsavelId },
      user,
    );
    const criado = await this.createArquivoUseCase.execute({
      ...data,
      enderecamentoId: data.enderecamentoId ?? null,
      suporte: data.suporte ?? SUPORTE_ARQUIVO.FISICO,
      responsavelId,
      dataAbertura: data.dataAbertura ?? hojeNoFusoDaInstancia(),
    });
    // Recarrega com o responsável, para a resposta.
    return this.carregar(criado.id);
  }

  async update(id: string, data: UpdateArquivoInput, user: JwtPayload): Promise<ArquivoAtualizado> {
    const current = await this.findOne(id, user);
    if (current.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Arquivo encerrado: reabra o arquivo para alterá-lo');
    }
    const mudaNivel = data.nivelAcesso !== undefined && data.nivelAcesso !== current.nivelAcesso;
    if (mudaNivel) {
      // Antes de qualquer escrita: sem permissão, nada do pedido é aplicado.
      await this.nivelAcessoCascata.assertPodeGerenciar(user);
    }
    await this.assertLocalEResponsavel(data, user);

    const { departamentoIds, nivelAcesso, ...scalar } = data;

    if (departamentoIds !== undefined) {
      const extra = [...new Set(departamentoIds)].filter((depId) => depId !== current.departamentoId);
      if (extra.length > 0) {
        const found = await this.departmentRepository.find({ where: { id: In(extra) } });
        if (found.length !== extra.length) {
          throw new BadRequestException(
            'Um ou mais departamentos vinculados não foram encontrados',
          );
        }
      }
      await this.arquivoRepository.syncDepartamentos(id, extra);
    }

    const hasScalarChanges = Object.values(scalar).some((value) => value !== undefined);
    const arquivo = hasScalarChanges
      ? await this.arquivoRepository.update(id, scalar)
      : await this.carregar(id);

    if (nivelAcesso === undefined || !mudaNivel) {
      return { arquivo, alteracoesEmCascata: [] };
    }
    const alteracoesEmCascata = await this.nivelAcessoCascata.aplicarAoArquivo(
      id,
      nivelAcesso,
      user,
    );
    return { arquivo: await this.carregar(id), alteracoesEmCascata };
  }

  // Encerrar o Arquivo vale como encerramento dos seus Dossiês ainda abertos: inicia a
  // contagem por ENCERRAMENTO_DOSSIE e fixa nos documentos da Fase Corrente a versão
  // vigente da Temporalidade da Classe de cada Dossiê.
  async encerrar(id: string, user: JwtPayload): Promise<Arquivo> {
    const current = await this.findOne(id, user);
    if (current.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Arquivo já está encerrado');
    }
    const dossies = await this.arquivoRepository.findDossiesAbertos(id);
    const fixacoes: FixacaoTemporalidade[] = [];
    for (const dossie of dossies) {
      if (!dossie.classeId) continue;
      const temporalidadeId = await this.classesService.temporalidadeVigente(dossie.classeId);
      if (temporalidadeId) fixacoes.push({ dossieId: dossie.id, temporalidadeId });
    }
    return this.arquivoRepository.encerrar(id, {
      dataEncerramento: new Date(),
      encerradoPorId: user.sub,
      fixacoes,
    });
  }

  // Reabrir cancela a contagem; só vale enquanto todos os documentos estão na Corrente.
  async reabrir(id: string, user: JwtPayload): Promise<Arquivo> {
    const current = await this.findOne(id, user);
    if (current.status === ARQUIVO_STATUS.ABERTO) {
      throw new ConflictException('Arquivo já está aberto');
    }
    if (await this.arquivoRepository.temDocumentoForaDaFaseCorrente(id)) {
      throw new ConflictException(
        'Só é possível reabrir o Arquivo com todos os documentos na Fase Corrente',
      );
    }
    return this.arquivoRepository.update(id, {
      status: ARQUIVO_STATUS.ABERTO,
      dataEncerramento: null,
      encerradoPorId: null,
    });
  }

  async remove(id: string, user: JwtPayload): Promise<void> {
    await this.findOne(id, user);
    try {
      await this.arquivoRepository.delete(id);
    } catch (error) {
      if ((error as { code?: string }).code === '23503') {
        throw new ConflictException('Este Arquivo tem Dossiês. Mova ou remova os Dossiês antes.');
      }
      throw error;
    }
  }
}
