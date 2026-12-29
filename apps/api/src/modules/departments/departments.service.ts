import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Department } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { ContaAtualService } from '../acesso/conta-atual.service';
import type {
  IDepartmentRepository,
  CreateDepartmentData,
  DepartmentComContagens,
  UpdateDepartmentData,
} from './interfaces/department-repository.interface';

export const DEPARTMENT_REPOSITORY = 'DEPARTMENT_REPOSITORY';

@Injectable()
export class DepartmentsService {
  constructor(
    @Inject(DEPARTMENT_REPOSITORY)
    private readonly departmentRepository: IDepartmentRepository,
    private readonly contaAtual: ContaAtualService,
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
      throw new ConflictException('Já existe um departamento com este nome');
    }
    await this.assertSiglaDisponivel(data.sigla);

    return this.departmentRepository.create(data);
  }

  async update(id: string, data: UpdateDepartmentData): Promise<Department> {
    await this.findOne(id);

    if (data.nome) {
      const existing = await this.departmentRepository.findByName(data.nome);
      if (existing && existing.id !== id) {
        throw new ConflictException('Já existe um departamento com este nome');
      }
    }
    if (data.sigla) {
      await this.assertSiglaDisponivel(data.sigla, id);
    }

    return this.departmentRepository.update(id, data);
  }

  // A sigla entra no código dos Arquivos novos; trocá-la não altera códigos já emitidos.
  private async assertSiglaDisponivel(sigla: string, departamentoId?: string): Promise<void> {
    const existing = await this.departmentRepository.findBySigla(sigla);
    if (existing && existing.id !== departamentoId) {
      throw new ConflictException('Já existe um departamento com esta sigla');
    }
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    return this.departmentRepository.delete(id);
  }
}
