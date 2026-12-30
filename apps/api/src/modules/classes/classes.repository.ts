import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import { Classe, ClasseDepartment } from '@ged/database';
import { exigirDestinos } from '../acesso/departamento-de-destino';
import type {
  ClasseQueryFilter,
  ClasseRecord,
  CreateClasseData,
  IClasseRepository,
  UpdateClasseData,
} from './interfaces/classe-repository.interface';

function toRecord(classe: Classe): ClasseRecord {
  return {
    id: classe.id,
    codigo: classe.codigo,
    nome: classe.nome,
    descricao: classe.descricao,
    isActive: classe.isActive,
    classeMaeId: classe.classeMaeId,
    departamentoIds: (classe.departamentos ?? []).map((d) => d.departamentoId).sort(),
    createdAt: classe.createdAt,
    updatedAt: classe.updatedAt,
  };
}

@Injectable()
export class ClassesRepository implements IClasseRepository {
  constructor(
    @InjectRepository(Classe)
    private readonly repo: Repository<Classe>,
  ) {}

  async findAll(filter?: ClasseQueryFilter): Promise<ClasseRecord[]> {
    const qb = this.repo
      .createQueryBuilder('classe')
      .leftJoinAndSelect('classe.departamentos', 'cd')
      .orderBy('classe.codigo', 'ASC');
    const departamentoIds = filter?.departamentoId
      ? [filter.departamentoId]
      : filter?.allowedDepartamentoIds;
    if (departamentoIds) {
      // Sem restrição (nenhuma linha em classe_departments) ou restrita a um dos departamentos.
      qb.where(
        departamentoIds.length === 0
          ? 'NOT EXISTS (SELECT 1 FROM classe_departments x WHERE x.classe_id = classe.id)'
          : `NOT EXISTS (SELECT 1 FROM classe_departments x WHERE x.classe_id = classe.id)
             OR EXISTS (SELECT 1 FROM classe_departments x
                        WHERE x.classe_id = classe.id AND x.departamento_id IN (:...departamentoIds))`,
        { departamentoIds: [...departamentoIds] },
      );
    }
    const classes = await qb.getMany();
    return classes.map(toRecord);
  }

  async findById(id: string): Promise<ClasseRecord | null> {
    const classe = await this.repo.findOne({ where: { id }, relations: { departamentos: true } });
    return classe ? toRecord(classe) : null;
  }

  async findByCodigo(codigo: string): Promise<ClasseRecord | null> {
    const classe = await this.repo.findOne({
      where: { codigo },
      relations: { departamentos: true },
    });
    return classe ? toRecord(classe) : null;
  }

  countFilhas(id: string): Promise<number> {
    return this.repo.count({ where: { classeMaeId: id } });
  }

  async create(data: CreateClasseData): Promise<ClasseRecord> {
    const id = await this.repo.manager.transaction(async (manager) => {
      const saved = await manager.save(
        manager.create(Classe, {
          codigo: data.codigo,
          nome: data.nome,
          descricao: data.descricao ?? null,
          isActive: data.isActive ?? true,
          classeMaeId: data.classeMaeId ?? null,
        }),
      );
      await this.replaceDepartamentos(manager, saved.id, data.departamentoIds ?? []);
      return saved.id;
    });
    return this.findByIdOrFail(id);
  }

  async update(id: string, data: UpdateClasseData): Promise<ClasseRecord> {
    await this.repo.manager.transaction(async (manager) => {
      const { departamentoIds, ...campos } = data;
      if (Object.keys(campos).length > 0) {
        await manager.update(Classe, id, campos);
      }
      if (departamentoIds !== undefined) {
        await this.replaceDepartamentos(manager, id, departamentoIds);
      }
    });
    return this.findByIdOrFail(id);
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  private async replaceDepartamentos(
    manager: EntityManager,
    classeId: string,
    departamentoIds: readonly string[],
  ): Promise<void> {
    const jaTinha = await manager.findBy(ClasseDepartment, { classeId });
    // Um inativo fica na Classe que já o tinha.
    await exigirDestinos(manager, departamentoIds.filter((id) => !jaTinha.some((atual) => atual.departamentoId === id)));
    await manager.delete(ClasseDepartment, { classeId });
    if (departamentoIds.length > 0) {
      await manager.insert(
        ClasseDepartment,
        departamentoIds.map((departamentoId) => ({ classeId, departamentoId })),
      );
    }
  }

  private async findByIdOrFail(id: string): Promise<ClasseRecord> {
    const classe = await this.repo.findOneOrFail({
      where: { id },
      relations: { departamentos: true },
    });
    return toRecord(classe);
  }
}
