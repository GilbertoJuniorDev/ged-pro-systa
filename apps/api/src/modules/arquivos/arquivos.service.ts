import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { Arquivo, NivelAcesso, Role } from '@ged/database';
import { ARQUIVO_STATUS, Department, NIVEL_ACESSO, ROLE } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService } from '../classes/classes.service';
import type { AlteracaoNivelAcesso } from '../nivel-acesso/nivel-acesso-cascata.service';
import { CreateArquivoUseCase, type CreateArquivoData } from './use-cases/create-arquivo.use-case';
import type {
  FixacaoTemporalidade,
  IArquivoRepository,
  ArquivoQueryFilter,
  PaginatedArquivos,
} from './interfaces/arquivo-repository.interface';

export const ARQUIVO_REPOSITORY = 'ARQUIVO_REPOSITORY';

// Papéis que enxergam todos os arquivos, sem restrição por departamento.
const PRIVILEGED_ROLES: readonly Role[] = [ROLE.SUPER_ADMIN, ROLE.ADMIN];

export interface UpdateArquivoInput {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly predio?: string | null;
  readonly sala?: string | null;
  readonly estante?: string | null;
  readonly prateleira?: string | null;
  readonly caixa?: string | null;
  readonly departamentoIds?: readonly string[];
  readonly nivelAcesso?: NivelAcesso;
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

  async findAll(
    filter: Omit<ArquivoQueryFilter, 'allowedDepartamentoIds'>,
    user: JwtPayload,
  ): Promise<PaginatedArquivos> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    if (allowed === null) {
      return this.arquivoRepository.findAll(filter);
    }
    if (allowed.length === 0) {
      return { data: [], total: 0, page, limit };
    }
    if (filter.departamentoId && !allowed.includes(filter.departamentoId)) {
      // Um departamento fora do escopo do usuário não deve vazar dados.
      return { data: [], total: 0, page, limit };
    }
    return this.arquivoRepository.findAll({ ...filter, allowedDepartamentoIds: allowed });
  }

  // `user` opcional: o caminho de escrita (já restrito por @Permissions via PermissionsGuard)
  // carrega o arquivo sem checagem de escopo. Na leitura, `user` é fornecido e validado.
  async findOne(id: string, user?: JwtPayload): Promise<Arquivo> {
    const arquivo = await this.arquivoRepository.findById(id);
    if (!arquivo) throw new NotFoundException('Arquivo não encontrado');
    if (user) {
      await this.assertCanAccess(arquivo, user);
    }
    return arquivo;
  }

  findDepartamentoIds(id: string): Promise<string[]> {
    return this.arquivoRepository.findDepartamentoIds(id);
  }

  findDepartamentoIdsByArquivos(ids: readonly string[]): Promise<Map<string, string[]>> {
    return this.arquivoRepository.findDepartamentoIdsByArquivos(ids);
  }

  countDossiesByArquivo(ids: readonly string[]): Promise<Map<string, number>> {
    return this.arquivoRepository.countDossiesByArquivo(ids);
  }

  async create(data: CreateArquivoData, user: JwtPayload): Promise<Arquivo> {
    if (data.nivelAcesso !== undefined && data.nivelAcesso !== NIVEL_ACESSO.RESTRITO) {
      await this.nivelAcessoCascata.assertPodeGerenciar(user);
    }
    return this.createArquivoUseCase.execute(data);
  }

  async update(id: string, data: UpdateArquivoInput, user: JwtPayload): Promise<ArquivoAtualizado> {
    const current = await this.findOne(id);
    if (current.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Arquivo encerrado: reabra o arquivo para alterá-lo');
    }
    const mudaNivel = data.nivelAcesso !== undefined && data.nivelAcesso !== current.nivelAcesso;
    if (mudaNivel) {
      // Antes de qualquer escrita: sem permissão, nada do pedido é aplicado.
      await this.nivelAcessoCascata.assertPodeGerenciar(user);
    }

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
      : await this.findOne(id);

    if (nivelAcesso === undefined || !mudaNivel) {
      return { arquivo, alteracoesEmCascata: [] };
    }
    const alteracoesEmCascata = await this.nivelAcessoCascata.aplicarAoArquivo(
      id,
      nivelAcesso,
      user,
    );
    return { arquivo: await this.findOne(id), alteracoesEmCascata };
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

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    try {
      await this.arquivoRepository.delete(id);
    } catch (error) {
      if ((error as { code?: string }).code === '23503') {
        throw new ConflictException(
          'Não é possível remover: existem dossiês vinculados a este arquivo',
        );
      }
      throw error;
    }
  }
}
