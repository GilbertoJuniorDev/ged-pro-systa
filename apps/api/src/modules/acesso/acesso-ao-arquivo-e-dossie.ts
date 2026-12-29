import type { ObjectLiteral } from 'typeorm';
import {
  ACOES_NO_ARQUIVO,
  ACOES_NO_DOSSIE,
  type AcaoNoArquivo,
  type AcaoNoDossie,
  type CodigoPermissao,
} from '@ged/types';
import { departamentosEmQueTem, temEmTodosOsDepartamentos, temNoDepartamento, type Acesso } from './acesso';

/*
 * A decisão de acesso ao Arquivo e ao Dossiê (spec #79): `podeNoArquivo` e `podeNoDossie` para um, e os
 * espelhos em SQL, para listas e totais. O Nível de acesso deles não esconde o próprio item: vê quem tem
 * perfil no departamento. O que está dentro se decide Documento a Documento (`acesso-ao-documento.ts`).
 * Regra que mudar em um muda no outro; os casos em `test/fixtures/acesso-aos-arquivos-e-dossies.ts` passam
 * pelos dois.
 */

/** Serve também ao Dossiê ou Arquivo que ainda vai ser criado no departamento. */
export interface DossieNoAcesso {
  readonly departamentoId: string;
}

export interface ArquivoNoAcesso {
  readonly departamentoId: string;
  readonly departamentosAdicionais: readonly string[];
}

export function podeNoDossie(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoDossie,
  { departamentoId }: DossieNoAcesso,
): boolean {
  return (
    acesso.ativo &&
    temNoDepartamento(acesso, 'VISUALIZAR', departamentoId) &&
    temNoDepartamento(acesso, acao, departamentoId)
  );
}

export function acoesNoDossie(acesso: Acesso, dossie: DossieNoAcesso): readonly AcaoNoDossie[] {
  return ACOES_NO_DOSSIE.filter((acao) => podeNoDossie(acesso, acao, dossie));
}

const EXIGE_NO_ARQUIVO: Readonly<
  Record<'VISUALIZAR' | AcaoNoArquivo, { readonly permissao: CodigoPermissao; readonly valeNoAdicional: boolean }>
> = {
  VISUALIZAR: { permissao: 'VISUALIZAR', valeNoAdicional: true },
  GERENCIAR_ARQUIVOS: { permissao: 'GERENCIAR_ARQUIVOS', valeNoAdicional: true },
  REMOVER: { permissao: 'GERENCIAR_ARQUIVOS', valeNoAdicional: false },
  MUDAR_DEPARTAMENTOS: { permissao: 'GERENCIAR_ARQUIVOS', valeNoAdicional: false },
  GERENCIAR_NIVEL_ACESSO: { permissao: 'GERENCIAR_NIVEL_ACESSO', valeNoAdicional: false },
};

export function podeNoArquivo(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoArquivo,
  arquivo: ArquivoNoAcesso,
): boolean {
  return acesso.ativo && temNoArquivo(acesso, 'VISUALIZAR', arquivo) && temNoArquivo(acesso, acao, arquivo);
}

function temNoArquivo(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoArquivo,
  { departamentoId, departamentosAdicionais }: ArquivoNoAcesso,
): boolean {
  const { permissao, valeNoAdicional } = EXIGE_NO_ARQUIVO[acao];
  return [departamentoId, ...(valeNoAdicional ? departamentosAdicionais : [])].some((id) =>
    temNoDepartamento(acesso, permissao, id),
  );
}

export function acoesNoArquivo(acesso: Acesso, arquivo: ArquivoNoAcesso): readonly AcaoNoArquivo[] {
  return ACOES_NO_ARQUIVO.filter((acao) => podeNoArquivo(acesso, acao, arquivo));
}

/** Uma condição de SQL, com os parâmetros dela. */
export interface CondicaoSql {
  readonly sql: string;
  readonly parametros: ObjectLiteral;
}

/** Só os Dossiês que a pessoa vê. */
export function dossiesVisiveisSql(acesso: Acesso, alias = 'dossie'): CondicaoSql {
  return visiveisSql(acesso, `${alias}.departamento_id = ANY(:acessoVisualizar)`);
}

/** Só os Arquivos que a pessoa vê. */
export function arquivosVisiveisSql(acesso: Acesso, alias = 'arquivo'): CondicaoSql {
  return visiveisSql(
    acesso,
    `(${alias}.departamento_id = ANY(:acessoVisualizar) OR ${alias}.id IN (
      SELECT ad.arquivo_id FROM arquivo_departments ad WHERE ad.departamento_id = ANY(:acessoVisualizar)
    ))`,
  );
}

function visiveisSql(acesso: Acesso, sql: string): CondicaoSql {
  if (!acesso.ativo) return { sql: 'FALSE', parametros: {} };
  if (temEmTodosOsDepartamentos(acesso, 'VISUALIZAR')) return { sql: 'TRUE', parametros: {} };
  return { sql, parametros: { acessoVisualizar: departamentosEmQueTem(acesso, 'VISUALIZAR') } };
}
