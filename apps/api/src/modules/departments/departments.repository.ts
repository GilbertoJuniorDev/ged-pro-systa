import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Arquivo, Department, Document, UserDepartment } from '@ged/database';
import type { Acesso } from '../acesso/acesso';
import { aplicarFiltroDeDocumentos } from '../documents/filtro-documentos';
import type {
  IDepartmentRepository,
  CreateDepartmentData,
  DepartmentComContagens,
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

  async findAllComContagens(acesso: Acesso): Promise<DepartmentComContagens[]> {
    const { manager } = this.repo;
    const documentosQb = manager
      .createQueryBuilder(Document, 'document')
      .leftJoin('document.dossie', 'dossie')
      .select('document.departamento_id', 'departamentoId')
      .addSelect('COUNT(*)::int', 'total')
      .groupBy('document.departamento_id');
    aplicarFiltroDeDocumentos(documentosQb, { acesso });

    const departments = await this.repo.find({ order: { nome: 'ASC' }, relations: { responsavel: true } });
    const arquivos = porDepartamento(
      await manager
        .createQueryBuilder(Arquivo, 'arquivo')
        .select('arquivo.departamento_id', 'departamentoId')
        .addSelect('COUNT(*)::int', 'total')
        .groupBy('arquivo.departamento_id')
        .getRawMany<ContagemRow>(),
    );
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
      siglaBloqueada: arquivos.has(department.id),
    }));
  }

  findById(id: string): Promise<Department | null> {
    return this.repo.findOne({ where: { id }, relations: { responsavel: true } });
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
}
