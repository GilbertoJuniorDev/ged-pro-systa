import type { NivelAcesso } from '@ged/database';
import type { AcaoNoArquivo, AcaoNoDossie, TipoDeAcesso } from '@ged/types';
import {
  COM_PERFIL_NO_ADICIONAL,
  COM_PERFIL_NO_DONO,
  GESTORES_NO_ADICIONAL,
  QUEM_ACESSA_TODOS,
  uuid,
  type NomeDaPessoa,
} from './acesso-aos-documentos';

/*
 * Quem vê e o que cada um pode fazer em cada Arquivo e Dossiê, escrito à mão a partir da spec #79, com as
 * mesmas pessoas dos Documentos. É o gabarito da decisão e do seu espelho em SQL: caso novo entra só aqui.
 */

const GESTORES_NO_DONO = ['gestor no dono', 'gestor com sigilosos no dono', 'liberada que é gestora no dono'] as const;
const VEEM_NO_DONO = [...COM_PERFIL_NO_DONO, ...QUEM_ACESSA_TODOS] as const;
const GERENCIAM_NIVEL = ['só gerencia o nível no dono', ...GESTORES_NO_DONO, ...QUEM_ACESSA_TODOS] as const;
const GERENCIAM_ARQUIVOS = ['só gerencia Arquivos no dono', ...GESTORES_NO_DONO, ...QUEM_ACESSA_TODOS] as const;

/** O próprio nível não esconde o item: os três níveis abrem para as mesmas pessoas. */
const NIVEIS = ['PUBLICO', 'RESTRITO', 'SIGILOSO'] as const satisfies readonly NivelAcesso[];

export interface CasoDeDossie {
  readonly id: string;
  readonly nome: string;
  readonly nivel: NivelAcesso;
  /** Todas as demais recebem 404. */
  readonly veem: readonly NomeDaPessoa[];
  /** Das que veem, as demais recebem 403. */
  readonly podem: Readonly<Record<AcaoNoDossie, readonly NomeDaPessoa[]>>;
}

/** Todos no departamento dono. */
export const CASOS_DE_DOSSIE: readonly CasoDeDossie[] = NIVEIS.map((nivel, i) => ({
  id: uuid(4, i + 1),
  nome: `Dossiê ${nivel}`,
  nivel,
  veem: VEEM_NO_DONO,
  podem: {
    GERENCIAR_DOSSIES: ['só gerencia Dossiês no dono', ...GESTORES_NO_DONO, ...QUEM_ACESSA_TODOS],
    CLASSIFICAR: ['só classifica no dono', ...GESTORES_NO_DONO, ...QUEM_ACESSA_TODOS],
    GERENCIAR_NIVEL_ACESSO: GERENCIAM_NIVEL,
  },
}));

export interface CasoDeArquivo {
  readonly id: string;
  readonly nome: string;
  readonly nivel: NivelAcesso;
  /** O acesso dado ao departamento adicional. Nulo: não foi compartilhado. */
  readonly adicional: TipoDeAcesso | null;
  readonly veem: readonly NomeDaPessoa[];
  readonly podem: Readonly<Record<AcaoNoArquivo, readonly NomeDaPessoa[]>>;
}

/** Todos no departamento dono, sem adicional e com cada tipo de acesso num adicional. */
export const CASOS_DE_ARQUIVO: readonly CasoDeArquivo[] = ([null, 'LEITURA', 'EDICAO'] as const).flatMap((adicional, grupo) =>
  NIVEIS.map((nivel, i) => ({
    id: uuid(5, grupo * NIVEIS.length + i + 1),
    nome: `Arquivo ${nivel}${adicional ? `, com ${adicional} no adicional` : ''}`,
    nivel,
    adicional,
    veem: adicional ? [...new Set([...VEEM_NO_DONO, ...COM_PERFIL_NO_ADICIONAL])] : VEEM_NO_DONO,
    podem: {
      GERENCIAR_ARQUIVOS: [
        ...GERENCIAM_ARQUIVOS,
        ...(adicional === 'EDICAO' ? (['só gerencia Arquivos no adicional', ...GESTORES_NO_ADICIONAL] as const) : []),
      ],
      // Só o departamento dono decide estas três, seja qual for o tipo.
      REMOVER: GERENCIAM_ARQUIVOS,
      MUDAR_DEPARTAMENTOS: GERENCIAM_ARQUIVOS,
      GERENCIAR_NIVEL_ACESSO: GERENCIAM_NIVEL,
    },
  })),
);
