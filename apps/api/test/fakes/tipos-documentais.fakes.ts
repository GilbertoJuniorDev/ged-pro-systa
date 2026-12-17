import type { TipoDocumental } from '@ged/database';
import type {
  CreateTipoDocumentalData,
  ITipoDocumentalRepository,
  UpdateTipoDocumentalData,
} from '@/modules/tipos-documentais/interfaces/tipo-documental-repository.interface';

// Fake em memória: o teste observa o comportamento pela API HTTP, não pelas chamadas.
export class InMemoryTipoDocumentalRepository implements ITipoDocumentalRepository {
  readonly rows = new Map<string, TipoDocumental>();
  // Ids de Tipos documentais referenciados por algum Documento.
  readonly usadosPorDocumentos = new Set<string>();
  private seq = 0;

  async findAll(): Promise<TipoDocumental[]> {
    return [...this.rows.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }

  async findById(id: string): Promise<TipoDocumental | null> {
    return this.rows.get(id) ?? null;
  }

  async findByNome(nome: string): Promise<TipoDocumental | null> {
    const alvo = nome.toLocaleLowerCase('pt-BR');
    return [...this.rows.values()].find((t) => t.nome.toLocaleLowerCase('pt-BR') === alvo) ?? null;
  }

  async create(data: CreateTipoDocumentalData): Promise<TipoDocumental> {
    this.seq += 1;
    const agora = new Date();
    const tipo: TipoDocumental = {
      id: `44444444-4444-4444-8444-${String(this.seq).padStart(12, '0')}`,
      nome: data.nome,
      descricao: data.descricao ?? null,
      isActive: true,
      createdAt: agora,
      updatedAt: agora,
    };
    this.rows.set(tipo.id, tipo);
    return tipo;
  }

  async update(id: string, data: UpdateTipoDocumentalData): Promise<TipoDocumental> {
    const atual = this.rows.get(id);
    if (!atual) throw new Error(`Tipo documental ${id} inexistente`);
    const atualizado = { ...atual, ...data, updatedAt: new Date() };
    this.rows.set(id, atualizado);
    return atualizado;
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }

  async emUsoPorDocumentos(id: string): Promise<boolean> {
    return this.usadosPorDocumentos.has(id);
  }
}
