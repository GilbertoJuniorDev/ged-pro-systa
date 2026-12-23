import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Department, Document, UserDepartment } from '@ged/database';
import { aplicarFiltroDeDocumentos } from '../documents/filtro-documentos';
import type {
  IDepartmentRepository,
  CreateDepartmentData,
  DepartmentComContagens,
  UpdateDepartmentData,
} from './interfaces/department-repository.interface';

interface ContagemRow {
  // Nulo: documentos sem departamento.
  readonly departamentoId: string | null;
  readonly total: number;
}

function porDepartamento(rows: readonly ContagemRow[]): ReadonlyMap<string | null, number> {
  return new Map(rows.map(({ departamentoId, total }) => [departamentoId, total]));
}

@Injectable()
export class DepartmentsRepository implements IDepartmentRepository {
  constructor(
    @InjectRepository(Department)
    private readonly repo: Repository<Department>,
  ) {}

  async findAllComContagens(): Promise<DepartmentComContagens[]> {
    const { manager } = this.repo;
    const documentosQb = manager
      .createQueryBuilder(Document, 'document')
      .leftJoin('document.dossie', 'dossie')
      .select('document.departamento_id', 'departamentoId')
      .addSelect('COUNT(*)::int', 'total')
      .groupBy('document.departamento_id');
    aplicarFiltroDeDocumentos(documentosQb, {});

    const departments = await this.repo.find({ order: { nome: 'ASC' } });
    const usuarios = porDepartamento(
      await manager
        .createQueryBuilder(UserDepartment, 'vinculo')
        .select('vinculo.departamento_id', 'departamentoId')
        .addSelect('COUNT(*)::int', 'total')
        .groupBy('vinculo.departamento_id')
        .getRawMany<ContagemRow>(),
    );
    const documentos = porDepartamento(await documentosQb.getRawMany<ContagemRow>());

    return departments.map((department) => ({
      ...department,
      usuariosCount: usuarios.get(department.id) ?? 0,
      documentosCount: documentos.get(department.id) ?? 0,
    }));
  }

  findAllActive(): Promise<Department[]> {
    return this.repo.find({ where: { isActive: true }, order: { nome: 'ASC' } });
  }

  findById(id: string): Promise<Department | null> {
    return this.repo.findOne({ where: { id } });
  }

  findByName(nome: string): Promise<Department | null> {
    return this.repo.findOne({ where: { nome } });
  }

  findBySigla(sigla: string): Promise<Department | null> {
    return this.repo.findOne({ where: { sigla } });
  }

  async create(data: CreateDepartmentData): Promise<Department> {
    const department = this.repo.create(data);
    return this.repo.save(department);
  }

  async update(id: string, data: UpdateDepartmentData): Promise<Department> {
    await this.repo.update(id, data);
    return this.repo.findOneOrFail({ where: { id } });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }
}
