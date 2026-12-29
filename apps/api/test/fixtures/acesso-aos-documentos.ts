import type { NivelAcesso } from '@ged/database';
import type { AcaoNoDocumento, CodigoPermissao, PermissaoDaEmpresa, PermissaoDoDepartamento } from '@ged/types';

/*
 * Quem vê e o que cada um pode fazer em cada Documento, escrito à mão a partir da spec #79. É o gabarito
 * da decisão de acesso e do seu espelho em SQL: os mesmos casos passam pelos dois, e caso novo entra só
 * aqui.
 */

export const uuid = (grupo: number, numero: number): string =>
  `${String(grupo).padStart(8, '0')}-0000-4000-8000-${String(numero).padStart(12, '0')}`;

export const DEPARTAMENTOS = { dono: uuid(1, 1), adicional: uuid(1, 2), outro: uuid(1, 3) } as const;
type Departamento = keyof typeof DEPARTAMENTOS;

interface Pessoa {
  readonly superAdmin?: boolean;
  readonly desativada?: boolean;
  readonly empresa?: readonly PermissaoDaEmpresa[];
  readonly departamentos?: Partial<Record<Departamento, readonly PermissaoDoDepartamento[]>>;
  /** O Departamento ativo que a tela dela informa. */
  readonly ativo?: Departamento;
}

const VE = ['VISUALIZAR'] as const;
const CONSULTA = ['VISUALIZAR', 'BAIXAR'] as const;
const VE_SIGILOSOS = ['VISUALIZAR', 'ACESSAR_SIGILOSOS'] as const;
const CONSULTA_SIGILOSOS = ['VISUALIZAR', 'BAIXAR', 'ACESSAR_SIGILOSOS'] as const;
const GESTAO = [
  'VISUALIZAR',
  'BAIXAR',
  'EDITAR_DOCUMENTOS',
  'GERENCIAR_DOSSIES',
  'GERENCIAR_ARQUIVOS',
  'EXCLUIR',
  'GERENCIAR_LIXEIRA',
  'CLASSIFICAR',
  'GERENCIAR_NIVEL_ACESSO',
  'TRANSFERIR_RECOLHER',
  'APROVAR_EXCLUSAO',
] as const;
const TODOS = ['ACESSAR_TODOS_DEPARTAMENTOS'] as const;

export const PESSOAS = {
  'sem perfil': {},
  'só vê no dono': { departamentos: { dono: VE } },
  'consulta no dono': { departamentos: { dono: CONSULTA } },
  'consulta no adicional': { departamentos: { adicional: CONSULTA } },
  'vê no dono e consulta no adicional': { departamentos: { dono: VE, adicional: CONSULTA } },
  'consulta em outro': { departamentos: { outro: CONSULTA } },
  'só edita no dono': { departamentos: { dono: ['VISUALIZAR', 'EDITAR_DOCUMENTOS'] } },
  'só gerencia o nível no dono': { departamentos: { dono: ['VISUALIZAR', 'GERENCIAR_NIVEL_ACESSO'] } },
  'só exclui no dono': { departamentos: { dono: ['VISUALIZAR', 'EXCLUIR'] } },
  'só cuida da Lixeira no dono': { departamentos: { dono: ['VISUALIZAR', 'GERENCIAR_LIXEIRA'] } },
  'só classifica no dono': { departamentos: { dono: ['VISUALIZAR', 'CLASSIFICAR'] } },
  'só transfere no dono': { departamentos: { dono: ['VISUALIZAR', 'TRANSFERIR_RECOLHER'] } },
  'só aprova exclusão no dono': { departamentos: { dono: ['VISUALIZAR', 'APROVAR_EXCLUSAO'] } },
  'só gerencia Dossiês no dono': { departamentos: { dono: ['VISUALIZAR', 'GERENCIAR_DOSSIES'] } },
  'só gerencia Arquivos no dono': { departamentos: { dono: ['VISUALIZAR', 'GERENCIAR_ARQUIVOS'] } },
  'gestor no dono': { departamentos: { dono: GESTAO }, ativo: 'dono' },
  'gestor no adicional': { departamentos: { adicional: GESTAO }, ativo: 'adicional' },
  'gestor em outro': { departamentos: { outro: GESTAO }, ativo: 'outro' },
  'consulta no dono e gestor em outro': { departamentos: { dono: CONSULTA, outro: GESTAO }, ativo: 'outro' },
  'sigilosos no dono': { departamentos: { dono: CONSULTA_SIGILOSOS } },
  'sigilosos no dono, sem baixar': { departamentos: { dono: VE_SIGILOSOS } },
  'sigilosos no adicional': { departamentos: { adicional: CONSULTA_SIGILOSOS } },
  'sigilosos em outro': { departamentos: { outro: CONSULTA_SIGILOSOS } },
  'gestor com sigilosos no dono': { departamentos: { dono: [...GESTAO, 'ACESSAR_SIGILOSOS'] } },
  'gestor com sigilosos no adicional': { departamentos: { adicional: [...GESTAO, 'ACESSAR_SIGILOSOS'] } },
  'autor sem perfil': {},
  'autor que consulta em outro': { departamentos: { outro: CONSULTA }, ativo: 'outro' },
  'autor gestor em outro': { departamentos: { outro: GESTAO }, ativo: 'outro' },
  'autor gestor em outro, sem dizer o ativo': { departamentos: { outro: GESTAO } },
  'autor gestor em outro, com um ativo em que não tem perfil': { departamentos: { outro: GESTAO }, ativo: 'dono' },
  'autor gestor em outro, com o ativo em que só consulta': {
    departamentos: { dono: CONSULTA, outro: GESTAO },
    ativo: 'dono',
  },
  'liberada sem perfil': {},
  'liberada que consulta no dono': { departamentos: { dono: CONSULTA } },
  'liberada que é gestora no dono': { departamentos: { dono: GESTAO } },
  'liberada que é gestora em outro': { departamentos: { outro: GESTAO }, ativo: 'outro' },
  auditor: { empresa: ['CONSULTAR_AUDITORIA'] },
  'todos os departamentos': { empresa: TODOS },
  'todos os departamentos, com sigilosos no dono': { empresa: TODOS, departamentos: { dono: VE_SIGILOSOS } },
  'todos os departamentos, liberada': { empresa: TODOS },
  'Super Admin': { superAdmin: true },
  desativada: { desativada: true, empresa: TODOS, departamentos: { dono: CONSULTA_SIGILOSOS } },
} as const satisfies Record<string, Pessoa>;

export type NomeDaPessoa = keyof typeof PESSOAS;
export const NOMES_DAS_PESSOAS = Object.keys(PESSOAS) as NomeDaPessoa[];

export const idDaPessoa = (nome: NomeDaPessoa): string => uuid(2, NOMES_DAS_PESSOAS.indexOf(nome) + 1);

export const pessoa = (nome: NomeDaPessoa): Pessoa => PESSOAS[nome];

export function permissoesPorDepartamento(nome: NomeDaPessoa): (readonly [string, readonly CodigoPermissao[]])[] {
  return Object.entries(pessoa(nome).departamentos ?? {}).map(
    ([departamento, permissoes]) => [DEPARTAMENTOS[departamento as Departamento], permissoes] as const,
  );
}

export const idDoAtivo = (nome: NomeDaPessoa): string | undefined => {
  const { ativo } = pessoa(nome);
  return ativo && DEPARTAMENTOS[ativo];
};

export interface Caso {
  readonly documento: string;
  readonly nivel: NivelAcesso;
  readonly departamento: Departamento | null;
  readonly adicional?: boolean;
  readonly autor?: NomeDaPessoa;
  readonly liberadas?: readonly NomeDaPessoa[];
  /** Todas as demais recebem 404. */
  readonly veem: readonly NomeDaPessoa[];
  /** Destas que veem, as demais recebem 403; o mesmo vale nos campos abaixo. */
  readonly baixam: readonly NomeDaPessoa[];
  readonly editam: readonly NomeDaPessoa[];
  readonly gerenciamNivel: readonly NomeDaPessoa[];
}

const ATIVAS = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);
export const QUEM_ACESSA_TODOS = [
  'todos os departamentos',
  'todos os departamentos, com sigilosos no dono',
  'todos os departamentos, liberada',
  'Super Admin',
] as const;
const EDITAM_NO_DONO = [
  'só edita no dono',
  'gestor no dono',
  'gestor com sigilosos no dono',
  'liberada que é gestora no dono',
] as const;
const GERENCIAM_NO_DONO = [
  'só gerencia o nível no dono',
  'gestor no dono',
  'gestor com sigilosos no dono',
  'liberada que é gestora no dono',
] as const;
const BAIXAM_NO_DONO = [
  'consulta no dono',
  'consulta no dono e gestor em outro',
  'gestor no dono',
  'gestor com sigilosos no dono',
  'sigilosos no dono',
  'autor gestor em outro, com o ativo em que só consulta',
  'liberada que consulta no dono',
  'liberada que é gestora no dono',
] as const;
export const COM_PERFIL_NO_DONO = [
  ...BAIXAM_NO_DONO,
  'só vê no dono',
  'só edita no dono',
  'só gerencia o nível no dono',
  'só exclui no dono',
  'só cuida da Lixeira no dono',
  'só classifica no dono',
  'só transfere no dono',
  'só aprova exclusão no dono',
  'só gerencia Dossiês no dono',
  'só gerencia Arquivos no dono',
  'vê no dono e consulta no adicional',
  'sigilosos no dono, sem baixar',
] as const;
export const BAIXAM_NO_ADICIONAL = [
  'consulta no adicional',
  'gestor no adicional',
  'sigilosos no adicional',
  'gestor com sigilosos no adicional',
  'vê no dono e consulta no adicional',
] as const;

export const CASOS: readonly Caso[] = [
  {
    documento: 'Público',
    nivel: 'PUBLICO',
    departamento: 'dono',
    adicional: true,
    veem: ATIVAS,
    baixam: ATIVAS,
    // Aberto a todos para ver e baixar, e só para isso.
    editam: [...EDITAM_NO_DONO, ...QUEM_ACESSA_TODOS],
    gerenciamNivel: [...GERENCIAM_NO_DONO, ...QUEM_ACESSA_TODOS],
  },
  {
    documento: 'Público sem departamento',
    nivel: 'PUBLICO',
    departamento: null,
    autor: 'autor gestor em outro',
    veem: ATIVAS,
    baixam: ATIVAS,
    editam: ['autor gestor em outro', ...QUEM_ACESSA_TODOS],
    gerenciamNivel: ['autor gestor em outro', ...QUEM_ACESSA_TODOS],
  },
  {
    documento: 'Restrito',
    nivel: 'RESTRITO',
    departamento: 'dono',
    // Protocolar não basta: com departamento, vale o perfil nele, e não no Departamento ativo.
    autor: 'autor gestor em outro',
    veem: [...COM_PERFIL_NO_DONO, ...QUEM_ACESSA_TODOS],
    baixam: [...BAIXAM_NO_DONO, ...QUEM_ACESSA_TODOS],
    editam: [...EDITAM_NO_DONO, ...QUEM_ACESSA_TODOS],
    gerenciamNivel: [...GERENCIAM_NO_DONO, ...QUEM_ACESSA_TODOS],
  },
  {
    documento: 'Restrito com departamento adicional',
    nivel: 'RESTRITO',
    departamento: 'dono',
    adicional: true,
    veem: [...COM_PERFIL_NO_DONO, ...BAIXAM_NO_ADICIONAL, ...QUEM_ACESSA_TODOS].filter(unico),
    // Quem vê por um departamento e baixa pelo outro soma as permissões.
    baixam: [...BAIXAM_NO_DONO, ...BAIXAM_NO_ADICIONAL, ...QUEM_ACESSA_TODOS],
    editam: [...EDITAM_NO_DONO, ...QUEM_ACESSA_TODOS],
    gerenciamNivel: [...GERENCIAM_NO_DONO, ...QUEM_ACESSA_TODOS],
  },
  {
    documento: 'Sigiloso',
    nivel: 'SIGILOSO',
    departamento: 'dono',
    autor: 'autor gestor em outro',
    liberadas: [
      'liberada sem perfil',
      'liberada que consulta no dono',
      'liberada que é gestora no dono',
      'liberada que é gestora em outro',
      'todos os departamentos, liberada',
    ],
    veem: [
      'liberada sem perfil',
      'liberada que consulta no dono',
      'liberada que é gestora no dono',
      'liberada que é gestora em outro',
      'todos os departamentos, liberada',
      'sigilosos no dono',
      'sigilosos no dono, sem baixar',
      'gestor com sigilosos no dono',
      'todos os departamentos, com sigilosos no dono',
    ],
    baixam: [
      'liberada que consulta no dono',
      'liberada que é gestora no dono',
      'todos os departamentos, liberada',
      'sigilosos no dono',
      'gestor com sigilosos no dono',
      'todos os departamentos, com sigilosos no dono',
    ],
    // Quem gerencia o Nível de acesso sem poder abrir o Sigiloso não muda nada nele.
    editam: [
      'liberada que é gestora no dono',
      'todos os departamentos, liberada',
      'gestor com sigilosos no dono',
      'todos os departamentos, com sigilosos no dono',
    ],
    gerenciamNivel: [
      'liberada que é gestora no dono',
      'todos os departamentos, liberada',
      'gestor com sigilosos no dono',
      'todos os departamentos, com sigilosos no dono',
    ],
  },
  {
    documento: 'Sigiloso sem ninguém liberado, com departamento adicional',
    nivel: 'SIGILOSO',
    departamento: 'dono',
    adicional: true,
    veem: [
      'sigilosos no dono',
      'sigilosos no dono, sem baixar',
      'gestor com sigilosos no dono',
      'sigilosos no adicional',
      'gestor com sigilosos no adicional',
      'todos os departamentos, com sigilosos no dono',
    ],
    baixam: [
      'sigilosos no dono',
      'gestor com sigilosos no dono',
      'sigilosos no adicional',
      'gestor com sigilosos no adicional',
      'todos os departamentos, com sigilosos no dono',
    ],
    editam: ['gestor com sigilosos no dono', 'todos os departamentos, com sigilosos no dono'],
    gerenciamNivel: ['gestor com sigilosos no dono', 'todos os departamentos, com sigilosos no dono'],
  },
  {
    documento: 'Restrito sem departamento',
    nivel: 'RESTRITO',
    departamento: null,
    autor: 'autor sem perfil',
    veem: ['autor sem perfil', ...QUEM_ACESSA_TODOS],
    baixam: QUEM_ACESSA_TODOS,
    editam: QUEM_ACESSA_TODOS,
    gerenciamNivel: QUEM_ACESSA_TODOS,
  },
  {
    documento: 'Restrito sem departamento, de autor que consulta no ativo',
    nivel: 'RESTRITO',
    departamento: null,
    autor: 'autor que consulta em outro',
    veem: ['autor que consulta em outro', ...QUEM_ACESSA_TODOS],
    baixam: ['autor que consulta em outro', ...QUEM_ACESSA_TODOS],
    editam: QUEM_ACESSA_TODOS,
    gerenciamNivel: QUEM_ACESSA_TODOS,
  },
  {
    documento: 'Restrito sem departamento, de autor gestor no ativo',
    nivel: 'RESTRITO',
    departamento: null,
    autor: 'autor gestor em outro',
    veem: ['autor gestor em outro', ...QUEM_ACESSA_TODOS],
    baixam: ['autor gestor em outro', ...QUEM_ACESSA_TODOS],
    editam: ['autor gestor em outro', ...QUEM_ACESSA_TODOS],
    gerenciamNivel: ['autor gestor em outro', ...QUEM_ACESSA_TODOS],
  },
  // Sem um Departamento ativo que valha, o autor continua a ver e não age.
  ...(
    [
      'autor gestor em outro, sem dizer o ativo',
      'autor gestor em outro, com um ativo em que não tem perfil',
    ] as const
  ).map(
    (autor): Caso => ({
      documento: `Restrito sem departamento, de ${autor}`,
      nivel: 'RESTRITO',
      departamento: null,
      autor,
      veem: [autor, ...QUEM_ACESSA_TODOS],
      baixam: QUEM_ACESSA_TODOS,
      editam: QUEM_ACESSA_TODOS,
      gerenciamNivel: QUEM_ACESSA_TODOS,
    }),
  ),
  {
    documento: 'Restrito sem departamento, de gestor em outro que só consulta no ativo',
    nivel: 'RESTRITO',
    departamento: null,
    autor: 'autor gestor em outro, com o ativo em que só consulta',
    veem: ['autor gestor em outro, com o ativo em que só consulta', ...QUEM_ACESSA_TODOS],
    baixam: ['autor gestor em outro, com o ativo em que só consulta', ...QUEM_ACESSA_TODOS],
    editam: QUEM_ACESSA_TODOS,
    gerenciamNivel: QUEM_ACESSA_TODOS,
  },
  {
    documento: 'Restrito sem departamento, com departamento adicional',
    nivel: 'RESTRITO',
    departamento: null,
    adicional: true,
    veem: [...BAIXAM_NO_ADICIONAL, ...QUEM_ACESSA_TODOS],
    baixam: [...BAIXAM_NO_ADICIONAL, ...QUEM_ACESSA_TODOS],
    editam: QUEM_ACESSA_TODOS,
    gerenciamNivel: QUEM_ACESSA_TODOS,
  },
  {
    documento: 'Sigiloso sem departamento',
    nivel: 'SIGILOSO',
    departamento: null,
    autor: 'autor gestor em outro',
    veem: [],
    baixam: [],
    editam: [],
    gerenciamNivel: [],
  },
  {
    documento: 'Sigiloso sem departamento, com o autor liberado',
    nivel: 'SIGILOSO',
    departamento: null,
    autor: 'autor gestor em outro',
    liberadas: ['autor gestor em outro', 'liberada sem perfil', 'liberada que é gestora em outro'],
    veem: ['autor gestor em outro', 'liberada sem perfil', 'liberada que é gestora em outro'],
    baixam: ['autor gestor em outro'],
    editam: ['autor gestor em outro'],
    gerenciamNivel: ['autor gestor em outro'],
  },
];

function unico<T>(item: T, i: number, todos: readonly T[]): boolean {
  return todos.indexOf(item) === i;
}

/** Quem tem só esta permissão, além de ver, no departamento dono. */
const SO_ISTO_NO_DONO: Readonly<Record<Exclude<AcaoNoDocumento, 'BAIXAR' | 'GERENCIAR_NIVEL_ACESSO'>, NomeDaPessoa>> = {
  EDITAR_DOCUMENTOS: 'só edita no dono',
  EXCLUIR: 'só exclui no dono',
  GERENCIAR_LIXEIRA: 'só cuida da Lixeira no dono',
  CLASSIFICAR: 'só classifica no dono',
  TRANSFERIR_RECOLHER: 'só transfere no dono',
  APROVAR_EXCLUSAO: 'só aprova exclusão no dono',
};

/**
 * Quem pode isto no Documento. As ações que o alteram seguem o mesmo caminho de editar, cada uma pela sua
 * permissão: quem tem todas pode todas, e quem tem uma só pode essa.
 */
export function quemPode(caso: Caso, acao: 'VISUALIZAR' | AcaoNoDocumento): readonly NomeDaPessoa[] {
  if (acao === 'VISUALIZAR') return caso.veem;
  if (acao === 'BAIXAR') return caso.baixam;
  if (acao === 'GERENCIAR_NIVEL_ACESSO') return caso.gerenciamNivel;
  return caso.editam.map((nome) => (nome === SO_ISTO_NO_DONO.EDITAR_DOCUMENTOS ? SO_ISTO_NO_DONO[acao] : nome));
}

export const idDoDocumento = (caso: Caso): string => uuid(3, CASOS.indexOf(caso) + 1);
