import type { NivelAcesso } from '@ged/database';
import type { CodigoPermissao, PermissaoDaEmpresa, PermissaoDoDepartamento } from '@ged/types';

/*
 * Quem vê e quem baixa cada Documento, escrito à mão a partir da spec #79. É o gabarito da decisão de
 * acesso e do seu espelho em SQL: os mesmos casos passam pelos dois, e caso novo entra só aqui.
 */

const uuid = (grupo: number, numero: number): string =>
  `${String(grupo).padStart(8, '0')}-0000-4000-8000-${String(numero).padStart(12, '0')}`;

export const DEPARTAMENTOS = { dono: uuid(1, 1), adicional: uuid(1, 2), outro: uuid(1, 3) } as const;
type Departamento = keyof typeof DEPARTAMENTOS;

interface Pessoa {
  readonly superAdmin?: boolean;
  readonly desativada?: boolean;
  readonly empresa?: readonly PermissaoDaEmpresa[];
  readonly departamentos?: Partial<Record<Departamento, readonly PermissaoDoDepartamento[]>>;
}

const VE = ['VISUALIZAR'] as const;
const CONSULTA = ['VISUALIZAR', 'BAIXAR'] as const;
const VE_SIGILOSOS = ['VISUALIZAR', 'ACESSAR_SIGILOSOS'] as const;
const CONSULTA_SIGILOSOS = ['VISUALIZAR', 'BAIXAR', 'ACESSAR_SIGILOSOS'] as const;
const TODOS = ['ACESSAR_TODOS_DEPARTAMENTOS'] as const;

export const PESSOAS = {
  'sem perfil': {},
  'só vê no dono': { departamentos: { dono: VE } },
  'consulta no dono': { departamentos: { dono: CONSULTA } },
  'consulta no adicional': { departamentos: { adicional: CONSULTA } },
  'vê no dono e consulta no adicional': { departamentos: { dono: VE, adicional: CONSULTA } },
  'consulta em outro': { departamentos: { outro: CONSULTA } },
  'sigilosos no dono': { departamentos: { dono: CONSULTA_SIGILOSOS } },
  'sigilosos no dono, sem baixar': { departamentos: { dono: VE_SIGILOSOS } },
  'sigilosos no adicional': { departamentos: { adicional: CONSULTA_SIGILOSOS } },
  'sigilosos em outro': { departamentos: { outro: CONSULTA_SIGILOSOS } },
  'autor sem perfil': {},
  'autor que consulta em outro': { departamentos: { outro: CONSULTA } },
  'liberada sem perfil': {},
  'liberada que consulta no dono': { departamentos: { dono: CONSULTA } },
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

interface Caso {
  readonly documento: string;
  readonly nivel: NivelAcesso;
  readonly departamento: Departamento | null;
  readonly adicional?: boolean;
  readonly autor?: NomeDaPessoa;
  readonly liberadas?: readonly NomeDaPessoa[];
  /** Todas as demais recebem 404. */
  readonly veem: readonly NomeDaPessoa[];
  /** Destas que veem, as demais recebem 403. */
  readonly baixam: readonly NomeDaPessoa[];
}

const ATIVAS = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);
const QUEM_ACESSA_TODOS = [
  'todos os departamentos',
  'todos os departamentos, com sigilosos no dono',
  'todos os departamentos, liberada',
  'Super Admin',
] as const;
const COM_PERFIL_NO_DONO = [
  'só vê no dono',
  'consulta no dono',
  'vê no dono e consulta no adicional',
  'sigilosos no dono',
  'sigilosos no dono, sem baixar',
  'liberada que consulta no dono',
] as const;

export const CASOS: readonly Caso[] = [
  { documento: 'Público', nivel: 'PUBLICO', departamento: 'dono', veem: ATIVAS, baixam: ATIVAS },
  { documento: 'Público sem departamento', nivel: 'PUBLICO', departamento: null, veem: ATIVAS, baixam: ATIVAS },
  {
    documento: 'Restrito',
    nivel: 'RESTRITO',
    departamento: 'dono',
    // Protocolar não basta: com departamento, vale o perfil nele.
    autor: 'autor que consulta em outro',
    veem: [...COM_PERFIL_NO_DONO, ...QUEM_ACESSA_TODOS],
    baixam: ['consulta no dono', 'sigilosos no dono', 'liberada que consulta no dono', ...QUEM_ACESSA_TODOS],
  },
  {
    documento: 'Restrito com departamento adicional',
    nivel: 'RESTRITO',
    departamento: 'dono',
    adicional: true,
    veem: [...COM_PERFIL_NO_DONO, 'consulta no adicional', 'sigilosos no adicional', ...QUEM_ACESSA_TODOS],
    baixam: [
      'consulta no dono',
      'sigilosos no dono',
      'liberada que consulta no dono',
      'consulta no adicional',
      'sigilosos no adicional',
      // Vê por um departamento e baixa pelo outro: as permissões se somam.
      'vê no dono e consulta no adicional',
      ...QUEM_ACESSA_TODOS,
    ],
  },
  {
    documento: 'Sigiloso',
    nivel: 'SIGILOSO',
    departamento: 'dono',
    autor: 'autor que consulta em outro',
    liberadas: ['liberada sem perfil', 'liberada que consulta no dono', 'todos os departamentos, liberada'],
    veem: [
      'liberada sem perfil',
      'liberada que consulta no dono',
      'todos os departamentos, liberada',
      'sigilosos no dono',
      'sigilosos no dono, sem baixar',
      'todos os departamentos, com sigilosos no dono',
    ],
    baixam: [
      'liberada que consulta no dono',
      'todos os departamentos, liberada',
      'sigilosos no dono',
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
      'sigilosos no adicional',
      'todos os departamentos, com sigilosos no dono',
    ],
    baixam: ['sigilosos no dono', 'sigilosos no adicional', 'todos os departamentos, com sigilosos no dono'],
  },
  {
    documento: 'Restrito sem departamento',
    nivel: 'RESTRITO',
    departamento: null,
    autor: 'autor sem perfil',
    veem: ['autor sem perfil', ...QUEM_ACESSA_TODOS],
    baixam: QUEM_ACESSA_TODOS,
  },
  {
    documento: 'Restrito sem departamento, de autor com perfil',
    nivel: 'RESTRITO',
    departamento: null,
    autor: 'autor que consulta em outro',
    veem: ['autor que consulta em outro', ...QUEM_ACESSA_TODOS],
    baixam: ['autor que consulta em outro', ...QUEM_ACESSA_TODOS],
  },
  {
    documento: 'Restrito sem departamento, com departamento adicional',
    nivel: 'RESTRITO',
    departamento: null,
    adicional: true,
    veem: [
      'consulta no adicional',
      'sigilosos no adicional',
      'vê no dono e consulta no adicional',
      ...QUEM_ACESSA_TODOS,
    ],
    baixam: [
      'consulta no adicional',
      'sigilosos no adicional',
      'vê no dono e consulta no adicional',
      ...QUEM_ACESSA_TODOS,
    ],
  },
  {
    documento: 'Sigiloso sem departamento',
    nivel: 'SIGILOSO',
    departamento: null,
    autor: 'autor que consulta em outro',
    veem: [],
    baixam: [],
  },
  {
    documento: 'Sigiloso sem departamento, com o autor liberado',
    nivel: 'SIGILOSO',
    departamento: null,
    autor: 'autor que consulta em outro',
    liberadas: ['autor que consulta em outro', 'liberada sem perfil'],
    veem: ['autor que consulta em outro', 'liberada sem perfil'],
    baixam: ['autor que consulta em outro'],
  },
];

export const idDoDocumento = (caso: Caso): string => uuid(3, CASOS.indexOf(caso) + 1);
