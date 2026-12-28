import { randomUUID } from 'crypto';
import { FindOperator, type DataSource, type EntityManager } from 'typeorm';
import { Department, Perfil, User, UserDepartment } from '@ged/database';

type Entidade = abstract new () => object;
type Linha = Record<string, unknown>;
type Onde = Record<string, unknown>;
interface Busca {
  readonly where?: Onde;
  readonly relations?: Record<string, boolean>;
}

const RELACOES = new Map<Entidade, Record<string, { readonly de: Entidade; readonly chave: string }>>([
  [User, { perfilEmpresa: { de: Perfil, chave: 'perfilEmpresaId' } }],
  [
    UserDepartment,
    {
      perfil: { de: Perfil, chave: 'perfilId' },
      departamento: { de: Department, chave: 'departamentoId' },
      usuario: { de: User, chave: 'usuarioId' },
    },
  ],
]);

function confere(valor: unknown, esperado: unknown): boolean {
  if (esperado === undefined) return true;
  if (!(esperado instanceof FindOperator)) return valor === esperado;
  if (esperado.type === 'in') return (esperado.value as readonly unknown[]).includes(valor);
  throw new Error(`Operador não simulado: ${esperado.type}`);
}

/**
 * Banco em memória com o pouco do EntityManager que os casos de uso de usuários e perfis usam.
 * Simula só os dados: toda decisão é a do código de produção. Uma transação que falha é desfeita;
 * a exclusividade entre pedidos simultâneos só se prova no Postgres (`*.db-spec.ts`).
 */
export class BancoFalso {
  private tabelas = new Map<Entidade, Linha[]>();

  linhas<T extends object>(entidade: abstract new () => T): T[] {
    return this.tabela(entidade) as T[];
  }

  inserir<T extends object>(entidade: abstract new () => T, dados: Partial<T>): T {
    const linha: Linha = { id: randomUUID(), createdAt: new Date('2026-01-01'), ...dados };
    this.tabela(entidade).push(linha);
    return linha as T;
  }

  limpar(): void {
    this.tabelas = new Map();
  }

  readonly manager = {
    find: (entidade: Entidade, busca: Busca = {}) => Promise.resolve(this.buscar(entidade, busca)),
    findBy: (entidade: Entidade, where: Onde) => Promise.resolve(this.buscar(entidade, { where })),
    findOne: (entidade: Entidade, busca: Busca) =>
      Promise.resolve(this.buscar(entidade, busca)[0] ?? null),
    findOneBy: (entidade: Entidade, where: Onde) =>
      Promise.resolve(this.buscar(entidade, { where })[0] ?? null),
    existsBy: (entidade: Entidade, where: Onde) =>
      Promise.resolve(this.buscar(entidade, { where }).length > 0),
    create: (_entidade: Entidade, dados: Linha) => ({ ...dados }),
    save: (entidade: Entidade, dados: Linha | Linha[]) =>
      Promise.resolve(
        Array.isArray(dados)
          ? dados.map((linha) => this.gravar(entidade, linha))
          : this.gravar(entidade, dados),
      ),
    update: (entidade: Entidade, where: Onde, dados: Linha) => {
      for (const linha of this.filtrar(entidade, where)) Object.assign(linha, dados);
      return Promise.resolve();
    },
    delete: (entidade: Entidade, where: Onde) => {
      const saem = new Set(this.filtrar(entidade, where));
      this.tabelas.set(entidade, this.tabela(entidade).filter((linha) => !saem.has(linha)));
      return Promise.resolve();
    },
    // Só a trava da transação passa por aqui.
    query: () => Promise.resolve([]),
  } as unknown as EntityManager;

  readonly dataSource = {
    manager: this.manager,
    transaction: async <T>(executar: (manager: EntityManager) => Promise<T>): Promise<T> => {
      const antes = new Map(
        [...this.tabelas].map(([entidade, linhas]) => [entidade, linhas.map((l) => ({ ...l }))]),
      );
      try {
        return await executar(this.manager);
      } catch (error) {
        this.tabelas = antes;
        throw error;
      }
    },
  } as unknown as DataSource;

  private tabela(entidade: Entidade): Linha[] {
    const linhas = this.tabelas.get(entidade) ?? [];
    this.tabelas.set(entidade, linhas);
    return linhas;
  }

  private filtrar(entidade: Entidade, where: Onde = {}): Linha[] {
    return this.tabela(entidade).filter((linha) =>
      Object.entries(where).every(([campo, esperado]) => confere(linha[campo], esperado)),
    );
  }

  // Devolve cópias, como o banco: alterar o que se leu não grava nada.
  private buscar(entidade: Entidade, { where, relations = {} }: Busca): Linha[] {
    return this.filtrar(entidade, where).map((linha) => {
      const copia = { ...linha };
      for (const [nome, pedida] of Object.entries(relations)) {
        const relacao = RELACOES.get(entidade)?.[nome];
        if (!relacao) throw new Error(`Relação não simulada: ${nome}`);
        if (pedida) copia[nome] = this.buscar(relacao.de, { where: { id: linha[relacao.chave] } })[0] ?? null;
      }
      return copia;
    });
  }

  private gravar(entidade: Entidade, dados: Linha): Linha {
    const existente = this.tabela(entidade).find((linha) => linha.id === dados.id);
    if (existente) return { ...Object.assign(existente, dados) };
    const padrao: Linha = entidade === User ? { role: 'VIEWER', isActive: true, perfilEmpresaId: null } : {};
    return { ...(this.inserir(entidade as new () => object, { ...padrao, ...dados }) as Linha) };
  }
}
