import type { ObjectLiteral } from 'typeorm';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';
import { ACOES_NO_DOCUMENTO, type AcaoNoDocumento, type CodigoPermissao } from '@ged/types';
import {
  departamentosEmQueTem,
  temEmAlgumDepartamento,
  temEmTodosOsDepartamentos,
  temNoDepartamento,
  temNoDepartamentoAtivo,
  type Acesso,
  type PerfilRecebido,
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
  /** Quem fez o pedido de exclusão pendente. Nulo: não há pedido, ou quem pediu foi removido. */
  readonly exclusaoPedidaPor: string | null;
}

export function podeNoDocumento(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoDocumento,
  documento: DocumentoNoAcesso,
): boolean {
  if (!acesso.ativo || !abre(acesso, documento)) return false;
  if (acao === 'VISUALIZAR') return true;
  // Público é aberto a todos para ver e baixar; o resto exige a permissão, como nos demais níveis.
  if (acao === 'BAIXAR' && documento.nivelAcesso === NIVEL_ACESSO.PUBLICO) return true;
  // Ninguém decide o próprio pedido, seja qual for o perfil, nem o Super Admin.
  if (acao === 'APROVAR_EXCLUSAO' && documento.exclusaoPedidaPor === acesso.usuarioId) return false;
  return temPara(acesso, acao, documento);
}

function abre(acesso: Acesso, documento: DocumentoNoAcesso): boolean {
  switch (documento.nivelAcesso) {
    case NIVEL_ACESSO.PUBLICO:
      return true;
    case NIVEL_ACESSO.RESTRITO:
      return temPara(acesso, 'VISUALIZAR', documento);
    case NIVEL_ACESSO.SIGILOSO:
      return documento.pessoasLiberadas.includes(acesso.usuarioId) || temPara(acesso, 'ACESSAR_SIGILOSOS', documento);
  }
}

/** Este perfil abre os Sigilosos do departamento em que foi dado, sem a pessoa ser liberada. */
export const abreSigilososPeloPerfil = ({ permissoes }: Pick<PerfilRecebido, 'permissoes'>): boolean =>
  permissoes.includes('ACESSAR_SIGILOSOS');

/** O que a pessoa pode fazer no Documento, além de vê-lo. */
export function acoesNoDocumento(acesso: Acesso, documento: DocumentoNoAcesso): readonly AcaoNoDocumento[] {
  return ACOES_NO_DOCUMENTO.filter((acao) => podeNoDocumento(acesso, acao, documento));
}

/**
 * A permissão que vale para um Documento que ainda vai entrar no departamento, ao Protocolar ou ao
 * mudar de departamento. Nulo: sem departamento, vale a do Departamento ativo.
 */
export function podeNoDestino(
  acesso: Acesso,
  codigo: 'PROTOCOLAR' | 'GERENCIAR_NIVEL_ACESSO',
  departamentoId: string | null,
): boolean {
  if (!acesso.ativo) return false;
  return departamentoId === null
    ? temNoDepartamentoAtivo(acesso, codigo)
    : temNoDepartamento(acesso, codigo, departamentoId);
}

/**
 * Quem abre uma fila da Gestão documental ou a Lixeira: a permissão dela no departamento pedido ou, sem
 * dizer qual, em algum. A fila lista tudo o que a pessoa vê; o que ela pode em cada item está em `acoes`.
 */
export function abreFila(
  acesso: Acesso,
  codigo: 'CLASSIFICAR' | 'GERENCIAR_LIXEIRA' | 'APROVAR_EXCLUSAO',
  departamentoId?: string,
): boolean {
  if (!acesso.ativo) return false;
  return departamentoId === undefined
    ? temEmAlgumDepartamento(acesso, codigo)
    : temNoDepartamento(acesso, codigo, departamentoId);
}

// O departamento adicional só consulta: o que altera o Documento conta apenas no dono.
const VALEM_NO_ADICIONAL: ReadonlySet<CodigoPermissao> = new Set(['VISUALIZAR', 'BAIXAR', 'ACESSAR_SIGILOSOS']);

// A permissão no departamento dono ou em um adicional: quem chega por mais de um soma as de todos.
function temPara(acesso: Acesso, codigo: CodigoPermissao, documento: DocumentoNoAcesso): boolean {
  const { departamentoId, departamentosAdicionais, criadoPor } = documento;
  if (temEmTodosOsDepartamentos(acesso, codigo)) return true;
  if (departamentoId === null && criadoPor === acesso.usuarioId && autorTem(acesso, codigo)) return true;
  return [departamentoId, ...(VALEM_NO_ADICIONAL.has(codigo) ? departamentosAdicionais : [])].some(
    (id) => id !== null && temNoDepartamento(acesso, codigo, id),
  );
}

// Sem departamento, o autor sempre vê o que protocolou, respeitado o Nível de acesso; no resto, valem
// as permissões do perfil dele no Departamento ativo.
function autorTem(acesso: Acesso, codigo: CodigoPermissao): boolean {
  if (codigo === 'ACESSAR_SIGILOSOS') return false;
  return codigo === 'VISUALIZAR' || temNoDepartamentoAtivo(acesso, codigo);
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
