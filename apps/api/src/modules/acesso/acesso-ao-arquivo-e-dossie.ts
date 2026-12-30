import type { ObjectLiteral } from 'typeorm';
import {
  ACOES_NO_ARQUIVO,
  ACOES_NO_DOSSIE,
  type AcaoNoArquivo,
  type AcaoNoDossie,
} from '@ged/types';
import { departamentosEmQueTem, estaInativo, temEmTodosOsDepartamentos, temNoDepartamento, type Acesso } from './acesso';
import { adicionaisQueValem, temNoDonoOuAdicional, type AdicionalNoAcesso, type Exigencia } from './departamentos-adicionais';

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
  readonly departamentosAdicionais: readonly AdicionalNoAcesso[];
}

export function podeNoDossie(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoDossie,
  { departamentoId }: DossieNoAcesso,
): boolean {
  return (
    acesso.ativo &&
    temNoDepartamento(acesso, 'VISUALIZAR', departamentoId) &&
    (acao === 'VISUALIZAR' || !estaInativo(acesso, departamentoId)) &&
    temNoDepartamento(acesso, acao, departamentoId)
  );
}

export function acoesNoDossie(acesso: Acesso, dossie: DossieNoAcesso): readonly AcaoNoDossie[] {
  return ACOES_NO_DOSSIE.filter((acao) => podeNoDossie(acesso, acao, dossie));
}

// Leitura no departamento adicional: só ver. Edição: também os dados, encerrar e reabrir.
const EXIGE_NO_ARQUIVO: Readonly<Record<'VISUALIZAR' | AcaoNoArquivo, Exigencia>> = {
  VISUALIZAR: { permissao: 'VISUALIZAR', noAdicional: 'SEMPRE' },
  GERENCIAR_ARQUIVOS: { permissao: 'GERENCIAR_ARQUIVOS', noAdicional: 'COM_EDICAO' },
  REMOVER: { permissao: 'GERENCIAR_ARQUIVOS', noAdicional: 'NUNCA' },
  MUDAR_DEPARTAMENTOS: { permissao: 'GERENCIAR_ARQUIVOS', noAdicional: 'NUNCA' },
  GERENCIAR_NIVEL_ACESSO: { permissao: 'GERENCIAR_NIVEL_ACESSO', noAdicional: 'NUNCA' },
};

export function podeNoArquivo(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoArquivo,
  arquivo: ArquivoNoAcesso,
): boolean {
  const { departamentoId, departamentosAdicionais } = arquivo;
  const tem = (exigida: 'VISUALIZAR' | AcaoNoArquivo): boolean => {
    const exigencia = EXIGE_NO_ARQUIVO[exigida];
    const adicionais = adicionaisQueValem(acesso, exigencia, departamentoId, departamentosAdicionais);
    return adicionais !== null && temNoDonoOuAdicional(acesso, exigencia, departamentoId, adicionais);
  };
  return acesso.ativo && tem('VISUALIZAR') && tem(acao);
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
