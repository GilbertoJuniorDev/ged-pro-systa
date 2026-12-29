import type { ObjectLiteral } from 'typeorm';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';
import type { AcaoNoDocumento, CodigoPermissao } from '@ged/types';
import {
  departamentosEmQueTem,
  temEmAlgumDepartamento,
  temEmTodosOsDepartamentos,
  temNoDepartamento,
  type Acesso,
} from './acesso';

/*
 * A decisão de acesso ao Documento (spec #79, ADR 0006): `podeNoDocumento` para um, e
 * `documentosVisiveisSql`, o seu espelho em SQL, para listas e totais. Nenhum papel passa por cima
 * dela. Regra que mudar em um muda no outro; os casos em `test/fixtures/acesso-aos-documentos.ts`
 * passam pelos dois.
 */

/** O que a decisão precisa saber de um Documento. */
export interface DocumentoNoAcesso {
  readonly nivelAcesso: NivelAcesso;
  readonly departamentoId: string | null;
  readonly criadoPor: string | null;
  readonly departamentosAdicionais: readonly string[];
  readonly pessoasLiberadas: readonly string[];
}

export function podeNoDocumento(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoDocumento,
  documento: DocumentoNoAcesso,
): boolean {
  if (!acesso.ativo) return false;
  if (documento.nivelAcesso === NIVEL_ACESSO.PUBLICO) return true;
  const abre =
    documento.nivelAcesso === NIVEL_ACESSO.SIGILOSO
      ? documento.pessoasLiberadas.includes(acesso.usuarioId) || temPara(acesso, 'ACESSAR_SIGILOSOS', documento)
      : temPara(acesso, 'VISUALIZAR', documento);
  return abre && (acao === 'VISUALIZAR' || temPara(acesso, acao, documento));
}

const ACOES: readonly AcaoNoDocumento[] = ['BAIXAR'];

/** O que a pessoa pode fazer no Documento, além de vê-lo. */
export function acoesNoDocumento(acesso: Acesso, documento: DocumentoNoAcesso): readonly AcaoNoDocumento[] {
  return ACOES.filter((acao) => podeNoDocumento(acesso, acao, documento));
}

// A permissão no departamento dono ou em um adicional: quem chega por mais de um soma as de todos.
function temPara(acesso: Acesso, codigo: CodigoPermissao, documento: DocumentoNoAcesso): boolean {
  const { departamentoId, departamentosAdicionais, criadoPor } = documento;
  if (temEmTodosOsDepartamentos(acesso, codigo)) return true;
  if (departamentoId === null && criadoPor === acesso.usuarioId && autorTem(acesso, codigo)) return true;
  return [departamentoId, ...departamentosAdicionais].some(
    (id) => id !== null && temNoDepartamento(acesso, codigo, id),
  );
}

// Sem departamento, o autor sempre vê o que protocolou, respeitado o Nível de acesso; no resto, valem
// as permissões dele em qualquer departamento.
function autorTem(acesso: Acesso, codigo: CodigoPermissao): boolean {
  if (codigo === 'ACESSAR_SIGILOSOS') return false;
  return codigo === 'VISUALIZAR' || temEmAlgumDepartamento(acesso, codigo);
}

/** Condição de WHERE, com os parâmetros dela: só os Documentos que a pessoa vê. */
export function documentosVisiveisSql(
  acesso: Acesso,
  alias = 'document',
): { readonly sql: string; readonly parametros: ObjectLiteral } {
  if (!acesso.ativo) return { sql: 'FALSE', parametros: {} };
  const comVisualizar = departamentosEmQueTem(acesso, 'VISUALIZAR');
  const comSigilosos = departamentosEmQueTem(acesso, 'ACESSAR_SIGILOSOS');
  const restrito = temEmTodosOsDepartamentos(acesso, 'VISUALIZAR')
    ? []
    : [
        `(${alias}.departamento_id IS NULL AND ${alias}.criado_por = :acessoUsuario)`,
        ...emUmDosDepartamentosSql(alias, 'acessoVisualizar', comVisualizar),
      ];
  const sigiloso = [
    `${alias}.id IN (SELECT dau.document_id FROM document_access_users dau WHERE dau.usuario_id = :acessoUsuario)`,
    ...emUmDosDepartamentosSql(alias, 'acessoSigilosos', comSigilosos),
  ];
  const ramos = [
    `${alias}.nivel_acesso = '${NIVEL_ACESSO.PUBLICO}'`,
    `(${[`${alias}.nivel_acesso = '${NIVEL_ACESSO.RESTRITO}'`, ...ou(restrito)].join(' AND ')})`,
    `(${[`${alias}.nivel_acesso = '${NIVEL_ACESSO.SIGILOSO}'`, ...ou(sigiloso)].join(' AND ')})`,
  ];
  return {
    sql: `(${ramos.join(' OR ')})`,
    parametros: {
      acessoUsuario: acesso.usuarioId,
      acessoVisualizar: comVisualizar,
      acessoSigilosos: comSigilosos,
    },
  };
}

const ou = (condicoes: readonly string[]): string[] =>
  condicoes.length > 0 ? [`(${condicoes.join(' OR ')})`] : [];

// `IN` com a subconsulta solta, e não EXISTS: o Postgres lê as liberações uma vez, e não estima uma
// leitura por Documento, o que o faria compilar a consulta (JIT) por mais tempo do que ela leva.
function emUmDosDepartamentosSql(alias: string, parametro: string, departamentos: readonly string[]): string[] {
  if (departamentos.length === 0) return [];
  return [
    `${alias}.departamento_id = ANY(:${parametro})`,
    `${alias}.id IN (
      SELECT dad.document_id FROM document_access_departments dad WHERE dad.departamento_id = ANY(:${parametro})
    )`,
  ];
}
