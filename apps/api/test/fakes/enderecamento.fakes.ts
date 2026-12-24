import type {
  CreateEnderecamentoData,
  EnderecamentoRecord,
  IEnderecamentoRepository,
  UpdateEnderecamentoData,
} from '@/modules/enderecamento/interfaces/enderecamento-repository.interface';
import type { NivelEnderecamento } from '@ged/database';

// Fake em memória do Endereçamento: o teste observa o comportamento pela API HTTP.
export class InMemoryEnderecamentoRepository implements IEnderecamentoRepository {
  readonly rows = new Map<string, EnderecamentoRecord>();
  // Contagem de Arquivos por nó, alimentada pelo teste (o fake de Arquivos é outro).
  arquivosPorNo: (id: string) => number = () => 0;
  private seq = 0;

  async findAll(): Promise<EnderecamentoRecord[]> {
    return [...this.rows.values()];
  }

  async findById(id: string): Promise<EnderecamentoRecord | null> {
    return this.rows.get(id) ?? null;
  }

  async findIrmao(
    paiId: string | null,
    nivel: NivelEnderecamento,
    nomeNormalizado: string,
  ): Promise<EnderecamentoRecord | null> {
    return (
      [...this.rows.values()].find(
        (r) => r.paiId === paiId && r.nivel === nivel && r.nomeNormalizado === nomeNormalizado,
      ) ?? null
    );
  }

  async countFilhos(id: string): Promise<number> {
    return [...this.rows.values()].filter((r) => r.paiId === id).length;
  }

  async countArquivos(id: string): Promise<number> {
    return this.arquivosPorNo(id);
  }

  async idsDaSubarvore(id: string): Promise<string[]> {
    const ids = [id];
    for (let i = 0; i < ids.length; i += 1) {
      for (const r of this.rows.values()) {
        if (r.paiId === ids[i]) ids.push(r.id);
      }
    }
    return ids;
  }

  async create(data: CreateEnderecamentoData): Promise<EnderecamentoRecord> {
    this.seq += 1;
    const id = `66666666-6666-4666-8666-${String(this.seq).padStart(12, '0')}`;
    const now = new Date('2026-01-01T00:00:00Z');
    const row: EnderecamentoRecord = { id, ...data, createdAt: now, updatedAt: now };
    this.rows.set(id, row);
    return row;
  }

  async update(id: string, data: UpdateEnderecamentoData): Promise<EnderecamentoRecord> {
    const current = this.rows.get(id);
    if (!current) throw new Error('not found');
    const next: EnderecamentoRecord = { ...current, ...data };
    this.rows.set(id, next);
    return next;
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }
}
