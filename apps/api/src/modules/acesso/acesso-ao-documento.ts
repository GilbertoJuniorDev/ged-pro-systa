import type { ObjectLiteral } from 'typeorm';
import { NIVEL_ACESSO, type Document, type NivelAcesso } from '@ged/database';
import { ACOES_NO_DOCUMENTO, type AcaoNoDocumento } from '@ged/types';
import {
  departamentosEmQueTem,
  estaInativo,
  temEmAlgumDepartamento,
  temEmTodosOsDepartamentos,
  temNoDepartamento,
  temNoDepartamentoAtivo,
  type Acesso,
  type PerfilRecebido,
} from './acesso';
import { adicionaisQueValem, temNoDonoOuAdicional, type AdicionalNoAcesso, type Exigencia } from './departamentos-adicionais';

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
  readonly departamentosAdicionais: readonly AdicionalNoAcesso[];
  readonly pessoasLiberadas: readonly string[];
  /** Quem fez o pedido de exclusão pendente. Nulo: não há pedido, ou quem pediu foi removido. */
  readonly exclusaoPedidaPor: string | null;
}

type DoDocumento = Pick<Document, 'nivelAcesso' | 'departamentoId' | 'criadoPor' | 'exclusaoSolicitadaPor'>;

/** Um Documento gravado, com as liberações dele, como a decisão o lê. */
export const documentoNoAcesso = (
  { nivelAcesso, departamentoId, criadoPor, exclusaoSolicitadaPor }: DoDocumento,
  liberacoes: Pick<DocumentoNoAcesso, 'departamentosAdicionais' | 'pessoasLiberadas'>,
): DocumentoNoAcesso => ({
  nivelAcesso,
  departamentoId,
  criadoPor,
  departamentosAdicionais: liberacoes.departamentosAdicionais,
  pessoasLiberadas: liberacoes.pessoasLiberadas,
  exclusaoPedidaPor: exclusaoSolicitadaPor,
});

export function podeNoDocumento(
  acesso: Acesso,
  acao: 'VISUALIZAR' | AcaoNoDocumento,
  documento: DocumentoNoAcesso,
): boolean {
  if (!acesso.ativo || !abre(acesso, documento)) return false;
  if (acao === 'VISUALIZAR') return true;
  // Público é aberto a todos para ver e baixar, e a liberação de um Sigiloso também inclui os dois; o resto
  // exige a permissão, como nos demais casos.
  if (acao === 'BAIXAR' && (documento.nivelAcesso === NIVEL_ACESSO.PUBLICO || liberado(acesso, documento))) return true;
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
      return liberado(acesso, documento) || temPara(acesso, 'ACESSAR_SIGILOSOS', documento);
  }
}

/** A liberação individual só existe no Sigiloso: o que sobrar dela em outro nível não vale. */
const liberado = (acesso: Acesso, { nivelAcesso, pessoasLiberadas }: DocumentoNoAcesso): boolean =>
  nivelAcesso === NIVEL_ACESSO.SIGILOSO && pessoasLiberadas.includes(acesso.usuarioId);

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
  if (!acesso.ativo || estaInativo(acesso, departamentoId)) return false;
  return departamentoId === null
    ? temNoDepartamentoAtivo(acesso, codigo)
    : temNoDepartamento(acesso, codigo, departamentoId);
}

/**
 * Quem abre uma fila da Gestão documental ou a Lixeira: a permissão dela em algum departamento. A fila é de um
 * departamento, que `@ExigeDepartamento` confere, e lista tudo o que a pessoa vê nele; o que ela pode em cada
 * item está em `acoes`.
 */
export function abreFila(
  acesso: Acesso,
  codigo: 'CLASSIFICAR' | 'GERENCIAR_LIXEIRA' | 'APROVAR_EXCLUSAO',
): boolean {
  return acesso.ativo && temEmAlgumDepartamento(acesso, codigo);
}

type Exigido = 'VISUALIZAR' | 'ACESSAR_SIGILOSOS' | AcaoNoDocumento;

// Leitura no departamento adicional: ver e baixar. Edição: também o que altera o Documento, menos o que é
// só do dono (excluir e decidir a exclusão, o Nível de acesso, e de que departamentos ele é).
const EXIGE_NO_DOCUMENTO: Readonly<Record<Exigido, Exigencia>> = {
  VISUALIZAR: { permissao: 'VISUALIZAR', noAdicional: 'SEMPRE' },
  BAIXAR: { permissao: 'BAIXAR', noAdicional: 'SEMPRE' },
  ACESSAR_SIGILOSOS: { permissao: 'ACESSAR_SIGILOSOS', noAdicional: 'SEMPRE' },
  EDITAR_DOCUMENTOS: { permissao: 'EDITAR_DOCUMENTOS', noAdicional: 'COM_EDICAO' },
  CLASSIFICAR: { permissao: 'CLASSIFICAR', noAdicional: 'COM_EDICAO' },
  TRANSFERIR_RECOLHER: { permissao: 'TRANSFERIR_RECOLHER', noAdicional: 'COM_EDICAO' },
  GERENCIAR_LIXEIRA: { permissao: 'GERENCIAR_LIXEIRA', noAdicional: 'COM_EDICAO' },
  MUDAR_DEPARTAMENTO: { permissao: 'EDITAR_DOCUMENTOS', noAdicional: 'NUNCA' },
  EXCLUIR: { permissao: 'EXCLUIR', noAdicional: 'NUNCA' },
  APROVAR_EXCLUSAO: { permissao: 'APROVAR_EXCLUSAO', noAdicional: 'NUNCA' },
  GERENCIAR_NIVEL_ACESSO: { permissao: 'GERENCIAR_NIVEL_ACESSO', noAdicional: 'NUNCA' },
};

function temPara(acesso: Acesso, acao: Exigido, documento: DocumentoNoAcesso): boolean {
  const exigencia = EXIGE_NO_DOCUMENTO[acao];
  const { departamentoId, criadoPor } = documento;
  const adicionais = adicionaisQueValem(acesso, exigencia, departamentoId, documento.departamentosAdicionais);
  if (adicionais === null) return false;
  if (temEmTodosOsDepartamentos(acesso, exigencia.permissao)) return true;
  if (departamentoId === null && criadoPor === acesso.usuarioId && autorTem(acesso, exigencia)) return true;
  return temNoDonoOuAdicional(acesso, exigencia, departamentoId, adicionais);
}

// Sem departamento, o autor sempre vê o que protocolou, respeitado o Nível de acesso; no resto, valem
// as permissões do perfil dele no Departamento ativo.
function autorTem(acesso: Acesso, { permissao }: Exigencia): boolean {
  if (permissao === 'ACESSAR_SIGILOSOS') return false;
  return permissao === 'VISUALIZAR' || temNoDepartamentoAtivo(acesso, permissao);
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
