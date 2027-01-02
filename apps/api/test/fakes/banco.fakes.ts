import { randomUUID } from 'crypto';
import { FindOperator, type DataSource, type EntityManager, type Repository } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Classe,
  Department,
  Document,
  DocumentAccessDepartment,
  Dossie,
  Perfil,
  RefreshToken,
  Temporalidade,
  TipoDocumental,
  User,
  UserDepartment,
} from '@ged/database';
import { PESSOAS_POR_PERFIL } from '@/modules/perfis/pessoas-por-perfil';

type Entidade = abstract new () => object;
type Linha = Record<string, unknown>;
type Onde = Record<string, unknown>;
interface Busca {
  readonly where?: Onde;
  /** `{ perfil: true }` ou caminhos, como 'dossie.classe'. */
  readonly relations?: Record<string, boolean> | readonly string[];
}

const RELACOES = new Map<Entidade, Record<string, { readonly de: Entidade; readonly chave: string }>>([
  [
    Arquivo,
    {
      responsavel: { de: User, chave: 'responsavelId' },
      departamento: { de: Department, chave: 'departamentoId' },
    },
  ],
  [Department, { responsavel: { de: User, chave: 'responsavelId' } }],
  [ArquivoDepartment, { departamento: { de: Department, chave: 'departamentoId' } }],
  [DocumentAccessDepartment, { departamento: { de: Department, chave: 'departamentoId' } }],
  [User, { perfilEmpresa: { de: Perfil, chave: 'perfilEmpresaId' } }],
  [
    UserDepartment,
    {
      perfil: { de: Perfil, chave: 'perfilId' },
      departamento: { de: Department, chave: 'departamentoId' },
      usuario: { de: User, chave: 'usuarioId' },
    },
  ],
  [
    Document,
    {
      departamento: { de: Department, chave: 'departamentoId' },
      classe: { de: Classe, chave: 'classeId' },
      temporalidade: { de: Temporalidade, chave: 'temporalidadeId' },
      dossie: { de: Dossie, chave: 'dossieId' },
      tipoDocumental: { de: TipoDocumental, chave: 'tipoDocumentalId' },
    },
  ],
  [
    Dossie,
    { classe: { de: Classe, chave: 'classeId' }, arquivo: { de: Arquivo, chave: 'arquivoId' } },
  ],
]);

/** Cada relação pedida, com os caminhos pedidos dentro dela. */
function relacoesPedidas(relations: NonNullable<Busca['relations']>): ReadonlyMap<string, readonly string[]> {
  const caminhos = Array.isArray(relations)
    ? (relations as readonly string[])
    : Object.entries(relations).flatMap(([nome, pedida]) => (pedida ? [nome] : []));
  const pedidas = new Map<string, string[]>();
  for (const caminho of caminhos) {
    const [nome = '', ...dentro] = caminho.split('.');
    const internos = pedidas.get(nome) ?? [];
    pedidas.set(nome, dentro.length > 0 ? [...internos, dentro.join('.')] : internos);
  }
  return pedidas;
}

/** O que as colunas de `users` valem quando não se informa nada. */
const PADRAO_DO_USUARIO: Linha = {
  superAdmin: false, convitePendente: false, conviteExpiraEm: null, conviteEnviadoEm: null, ultimoAcessoEm: null,
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function confere(valor: unknown, esperado: unknown): boolean {
  if (esperado === undefined) return true;
  // Como a coluna uuid: não distingue maiúsculas.
  if (typeof esperado === 'string' && UUID.test(esperado)) return valor === esperado.toLowerCase();
  if (!(esperado instanceof FindOperator)) return valor === esperado;
  // O único SQL cru das buscas: `mesmoEmail`.
  if (esperado.type === 'raw') {
    return String(valor).toLowerCase() === String(esperado.objectLiteralParameters?.email).toLowerCase();
  }
  if (esperado.type === 'in') return (esperado.value as readonly unknown[]).includes(valor);
  if (esperado.type === 'isNull') return (valor ?? null) === null;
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
    const linha: Linha = {
      id: randomUUID(),
      createdAt: new Date('2026-01-01'),
      ...((entidade as Entidade) === User && PADRAO_DO_USUARIO),
      ...dados,
    };
    this.tabela(entidade).push(linha);
    return linha as T;
  }

  /** Uma sessão aberta da pessoa, para o `sid` de um token de teste. */
  sessaoDe(userId: string): string {
    const aberta = this.linhas(RefreshToken).find((linha) => linha.userId === userId);
    return (aberta ?? this.inserir(RefreshToken, { userId, sessaoId: randomUUID() })).sessaoId;
  }

  limpar(): void {
    this.tabelas = new Map();
  }

  readonly manager = {
    find: (entidade: Entidade, busca: Busca = {}) => Promise.resolve(this.buscar(entidade, busca)),
    // Sem páginas: a paginação se prova no Postgres.
    findAndCount: (entidade: Entidade, busca: Busca = {}) => {
      const linhas = this.buscar(entidade, busca);
      return Promise.resolve([linhas, linhas.length]);
    },
    findBy: (entidade: Entidade, where: Onde) => Promise.resolve(this.buscar(entidade, { where })),
    findOne: (entidade: Entidade, busca: Busca) =>
      Promise.resolve(this.buscar(entidade, busca)[0] ?? null),
    findOneOrFail: (entidade: Entidade, busca: Busca) => {
      const [linha] = this.buscar(entidade, busca);
      return linha ? Promise.resolve(linha) : Promise.reject(new Error('Linha não encontrada'));
    },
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
    update: (entidade: Entidade, criterio: string | Onde, dados: Linha) => {
      const where = typeof criterio === 'string' ? { id: criterio } : criterio;
      const informados = Object.entries(dados).filter(([, valor]) => valor !== undefined);
      const linhas = this.filtrar(entidade, where);
      for (const linha of linhas) Object.assign(linha, Object.fromEntries(informados));
      return Promise.resolve({ affected: linhas.length });
    },
    delete: (entidade: Entidade, criterio: string | Onde) => {
      const saem = new Set(this.filtrar(entidade, typeof criterio === 'string' ? { id: criterio } : criterio));
      this.tabelas.set(entidade, this.tabela(entidade).filter((linha) => !saem.has(linha)));
      return Promise.resolve({ affected: saem.size });
    },
    // Só passam por aqui a trava da transação e esta contagem, provada no Postgres.
    query: (sql: string) => Promise.resolve(sql === PESSOAS_POR_PERFIL ? this.pessoasPorPerfil() : []),
    transaction: <T>(executar: (manager: EntityManager) => Promise<T>) => this.dataSource.transaction(executar),
  } as unknown as EntityManager;

  readonly dataSource = {
    manager: this.manager,
    transaction: async <T>(executar: (manager: EntityManager) => Promise<T>): Promise<T> => {
      const antes = [...this.tabelas].map(
        ([entidade, linhas]) => [entidade, linhas.map((linha) => ({ linha, copia: { ...linha } }))] as const,
      );
      try {
        return await executar(this.manager);
      } catch (error) {
        // Devolve os valores às mesmas linhas, que o teste pode ter em mãos.
        this.tabelas = new Map(
          antes.map(([entidade, linhas]) => [entidade, linhas.map(({ linha, copia }) => Object.assign(linha, copia))]),
        );
        throw error;
      }
    },
  } as unknown as DataSource;

  repositorio<T extends object>(entidade: abstract new () => T): Repository<T> {
    const porId = (criterio: string | Onde): Onde => (typeof criterio === 'string' ? { id: criterio } : criterio);
    return {
      manager: this.manager,
      find: (busca?: Busca) => Promise.resolve(this.buscar(entidade, busca ?? {})),
      findOne: (busca: Busca) => Promise.resolve(this.buscar(entidade, busca)[0] ?? null),
      findOneOrFail: (busca: Busca) => Promise.resolve(this.buscar(entidade, busca)[0]),
      create: (dados: Linha) => ({ ...dados }),
      save: (dados: Linha) => Promise.resolve(this.gravar(entidade, dados)),
      update: (criterio: string | Onde, dados: Linha) =>
        this.manager.update(entidade as never, porId(criterio) as never, dados as never),
      delete: (criterio: string | Onde) =>
        this.manager.delete(entidade as never, porId(criterio) as never),
    } as unknown as Repository<T>;
  }

  private pessoasPorPerfil(): { perfilId: string; pessoas: number }[] {
    const recebidos = [
      ...this.linhas(User).map(({ id, perfilEmpresaId }) => [perfilEmpresaId, id] as const),
      ...this.linhas(UserDepartment).map(({ usuarioId, perfilId }) => [perfilId, usuarioId] as const),
    ];
    return this.linhas(Perfil).map(({ id }) => ({
      perfilId: id,
      pessoas: new Set(recebidos.flatMap(([perfilId, usuarioId]) => (perfilId === id ? [usuarioId] : []))).size,
    }));
  }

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
      for (const [nome, dentro] of relacoesPedidas(relations)) {
        // Uma lista, como os itens de um ato, vem na própria linha do teste.
        if (Array.isArray(linha[nome])) continue;
        const relacao = RELACOES.get(entidade)?.[nome];
        if (!relacao) throw new Error(`Relação não simulada: ${nome}`);
        const id = linha[relacao.chave] ?? null;
        copia[nome] = this.buscar(relacao.de, { where: { id }, relations: dentro })[0] ?? null;
      }
      return copia;
    });
  }

  private gravar(entidade: Entidade, dados: Linha): Linha {
    const existente = this.tabela(entidade).find((linha) => linha.id === dados.id);
    if (existente) return { ...Object.assign(existente, dados) };
    const padrao: Linha = entidade === User ? { isActive: true, perfilEmpresaId: null } : {};
    return { ...(this.inserir(entidade as new () => object, { ...padrao, ...dados }) as Linha) };
  }
}
