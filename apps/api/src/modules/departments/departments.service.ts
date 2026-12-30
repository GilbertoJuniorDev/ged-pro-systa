import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Department } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { comDuplicidadeTraduzida } from '../../common/database/duplicidade';
import { ContaAtualService } from '../acesso/conta-atual.service';
import type {
  IDepartmentRepository,
  CreateDepartmentData,
  DepartmentComContagens,
  UpdateDepartmentData,
} from './interfaces/department-repository.interface';
import { assertResponsavel, listarResponsaveis } from './responsavel';
import { AtualizarDepartamentoUseCase } from './use-cases/atualizar-departamento.use-case';
import { RemoverDepartamentoUseCase } from './use-cases/remover-departamento.use-case';

export const DEPARTMENT_REPOSITORY = 'DEPARTMENT_REPOSITORY';

const JA_EXISTE = {
  nome: 'Já existe um departamento com este nome',
  sigla: 'Já existe um departamento com esta sigla',
} as const;

@Injectable()
export class DepartmentsService {
  constructor(
    @Inject(DEPARTMENT_REPOSITORY)
    private readonly departmentRepository: IDepartmentRepository,
    private readonly contaAtual: ContaAtualService,
    private readonly atualizar: AtualizarDepartamentoUseCase,
    private readonly remover: RemoverDepartamentoUseCase,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  // A contagem de documentos é a dos que a pessoa vê, como nas listas.
  async findAll(user: JwtPayload): Promise<DepartmentComContagens[]> {
    return this.departmentRepository.findAllComContagens(await this.contaAtual.acesso(user));
  }

  async findOne(id: string): Promise<Department> {
    const department = await this.departmentRepository.findById(id);
    if (!department) throw new NotFoundException('Departamento não encontrado');
    return department;
  }

  async create(data: CreateDepartmentData): Promise<Department> {
    const existing = await this.departmentRepository.findByName(data.nome);
    if (existing) {
      throw new ConflictException(JA_EXISTE.nome);
    }
    await this.assertSiglaDisponivel(data.sigla);
    if (data.responsavelId) await assertResponsavel(this.dataSource.manager, data.responsavelId);

    const { id } = await comDuplicidadeTraduzida(JA_EXISTE, () => this.departmentRepository.create(data));
    return this.findOne(id);
  }

  async update(id: string, data: UpdateDepartmentData): Promise<Department> {
    // O id gravado, e não o do pedido, que pode vir em maiúsculas.
    const atual = await this.findOne(id);

    if (data.nome) {
      const existing = await this.departmentRepository.findByName(data.nome);
      if (existing && existing.id !== atual.id) {
        throw new ConflictException(JA_EXISTE.nome);
      }
    }
    if (data.sigla) {
      await this.assertSiglaDisponivel(data.sigla, atual.id);
    }

    return comDuplicidadeTraduzida(JA_EXISTE, () => this.atualizar.execute(atual.id, data));
  }

  // A sigla entra no código dos Arquivos: depois do primeiro, não muda (`AtualizarDepartamentoUseCase`).
  private async assertSiglaDisponivel(sigla: string, departamentoId?: string): Promise<void> {
    const existing = await this.departmentRepository.findBySigla(sigla);
    if (existing && existing.id !== departamentoId) {
      throw new ConflictException(JA_EXISTE.sigla);
    }
  }

  remove(id: string): Promise<void> {
    return this.remover.execute(id);
  }

  findResponsaveis(): Promise<{ id: string; nome: string }[]> {
    return listarResponsaveis(this.dataSource.manager);
  }
}
