import type {
  ClasseQueryFilter,
  ClasseRecord,
  CreateClasseData,
  IClasseRepository,
  UpdateClasseData,
} from '@/modules/classes/interfaces/classe-repository.interface';
import type {
  ITemporalidadeRepository,
  TemporalidadeRecord,
  CreateTemporalidadeData,
} from '@/modules/classes/interfaces/temporalidade-repository.interface';

// Fakes em memória: o teste observa o comportamento pela API HTTP, não pelas chamadas.
export class InMemoryClasseRepository implements IClasseRepository {
  readonly rows = new Map<string, ClasseRecord>();
  private seq = 0;

  async findAll(filter?: ClasseQueryFilter): Promise<ClasseRecord[]> {
    const all = [...this.rows.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
    const depts = filter?.departamentoId
      ? [filter.departamentoId]
      : filter?.allowedDepartamentoIds;
    if (!depts) return all;
    return all.filter(
      (c) => c.departamentoIds.length === 0 || c.departamentoIds.some((d) => depts.includes(d)),
    );
  }

  async findById(id: string): Promise<ClasseRecord | null> {
    return this.rows.get(id) ?? null;
  }

  async findByCodigo(codigo: string): Promise<ClasseRecord | null> {
    return [...this.rows.values()].find((c) => c.codigo === codigo) ?? null;
  }

  async countFilhas(id: string): Promise<number> {
    return [...this.rows.values()].filter((c) => c.classeMaeId === id).length;
  }

  async create(data: CreateClasseData): Promise<ClasseRecord> {
    this.seq += 1;
    const id = `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`;
    const now = new Date('2026-01-01T00:00:00Z');
    const row: ClasseRecord = {
      id,
      codigo: data.codigo,
      nome: data.nome,
      descricao: data.descricao ?? null,
      isActive: data.isActive ?? true,
      classeMaeId: data.classeMaeId ?? null,
      departamentoIds: [...(data.departamentoIds ?? [])],
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(id, row);
    return row;
  }

  async update(id: string, data: UpdateClasseData): Promise<ClasseRecord> {
    const current = this.rows.get(id);
    if (!current) throw new Error('not found');
    const next: ClasseRecord = {
      ...current,
      ...(data.codigo !== undefined ? { codigo: data.codigo } : {}),
      ...(data.nome !== undefined ? { nome: data.nome } : {}),
      ...(data.descricao !== undefined ? { descricao: data.descricao } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(data.classeMaeId !== undefined ? { classeMaeId: data.classeMaeId } : {}),
      ...(data.departamentoIds !== undefined
        ? { departamentoIds: [...data.departamentoIds] }
        : {}),
    };
    this.rows.set(id, next);
    return next;
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }
}

export class InMemoryTemporalidadeRepository implements ITemporalidadeRepository {
  readonly rows: TemporalidadeRecord[] = [];

  async findByClasse(classeId: string): Promise<TemporalidadeRecord[]> {
    return this.rows.filter((t) => t.classeId === classeId).sort((a, b) => b.versao - a.versao);
  }

  async findVigentes(): Promise<TemporalidadeRecord[]> {
    return this.rows.filter(
      (t) => !this.rows.some((o) => o.classeId === t.classeId && o.versao > t.versao),
    );
  }

  async countByClasse(classeId: string): Promise<number> {
    return this.rows.filter((t) => t.classeId === classeId).length;
  }

  async publish(data: CreateTemporalidadeData): Promise<TemporalidadeRecord> {
    const versao = (await this.countByClasse(data.classeId)) + 1;
    const row: TemporalidadeRecord = {
      id: `t-${data.classeId}-${versao}`,
      classeId: data.classeId,
      versao,
      prazoCorrente: data.prazoCorrente,
      prazoIntermediario: data.prazoIntermediario,
      unidade: data.unidade,
      eventoInicio: data.eventoInicio,
      destinacao: data.destinacao,
      baseLegal: data.baseLegal ?? null,
      observacao: data.observacao ?? null,
      vigenteDesde: data.vigenteDesde,
      criadoPor: data.criadoPor,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    };
    this.rows.push(row);
    return row;
  }
}
