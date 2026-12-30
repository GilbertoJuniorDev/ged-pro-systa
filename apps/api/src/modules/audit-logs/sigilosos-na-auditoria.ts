import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import {
  AuditLog,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  NIVEL_ACESSO,
} from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { podeNoDocumento, type DocumentoNoAcesso } from '../acesso/acesso-ao-documento';
import { ContaAtualService } from '../acesso/conta-atual.service';

const DOCUMENTO = 'Document';

/**
 * De quais registros a pessoa não recebe os dados (spec #79): os de um Documento que é Sigiloso hoje, ou era
 * no registro, e que ela não pode abrir. Quem diz se ela o abre é a decisão de acesso, com o Documento como
 * está agora. De um Documento que não existe mais, vale o que a Auditoria guardou: se algum registro dele
 * diz Sigiloso, todos se ocultam; o que não diz o nível também.
 */
@Injectable()
export class SigilososNaAuditoria {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly contaAtual: ContaAtualService,
  ) {}

  /** Lê uma vez só o que a página inteira precisa. */
  async ocultos(registros: readonly AuditLog[], user: JwtPayload): Promise<(registro: AuditLog) => boolean> {
    const { manager } = this.dataSource;
    const ids = [...new Set(registros.flatMap((registro) => idDoDocumento(registro) ?? []))];
    const [acesso, documentos] = await Promise.all([this.contaAtual.acesso(user), lerDocumentos(manager, ids)]);
    const foramSigilosos = await sigilososEmAlgumRegistro(manager, ids.filter((id) => !documentos.has(id)));

    return (registro) => {
      if (registro.entidade !== DOCUMENTO) return false;
      const id = idDoDocumento(registro);
      const documento = id === null ? undefined : documentos.get(id);
      if (documento) {
        const sigiloso = documento.nivelAcesso === NIVEL_ACESSO.SIGILOSO || dizSigiloso(registro);
        return sigiloso && !podeNoDocumento(acesso, 'VISUALIZAR', documento);
      }
      return id === null || foramSigilosos.has(id) || niveisGravados(registro).length === 0 || dizSigiloso(registro);
    };
  }
}

async function lerDocumentos(
  manager: EntityManager,
  ids: readonly string[],
): Promise<ReadonlyMap<string, DocumentoNoAcesso>> {
  if (ids.length === 0) return new Map();
  const [documentos, adicionais, liberadas] = await Promise.all([
    manager.find(Document, {
      where: { id: In([...ids]) },
      select: { id: true, nivelAcesso: true, departamentoId: true, criadoPor: true, exclusaoSolicitadaPor: true },
    }),
    manager.find(DocumentAccessDepartment, { where: { documentId: In([...ids]) } }),
    manager.find(DocumentAccessUser, { where: { documentId: In([...ids]) } }),
  ]);
  return new Map(
    documentos.map(({ id, nivelAcesso, departamentoId, criadoPor, exclusaoSolicitadaPor }) => [
      id,
      {
        nivelAcesso,
        departamentoId,
        criadoPor,
        departamentosAdicionais: adicionais.filter(({ documentId }) => documentId === id),
        pessoasLiberadas: liberadas.flatMap((l) => (l.documentId === id ? [l.usuarioId] : [])),
        exclusaoPedidaPor: exclusaoSolicitadaPor,
      },
    ]),
  );
}

async function sigilososEmAlgumRegistro(
  manager: EntityManager,
  ids: readonly string[],
): Promise<ReadonlySet<string | null>> {
  if (ids.length === 0) return new Set();
  const registros = await manager.find(AuditLog, {
    where: { entidade: DOCUMENTO, entidadeId: In(ids.flatMap(formasDoId)) },
    select: { id: true, entidade: true, entidadeId: true, nivelAcesso: true, dadosAnteriores: true, dadosNovos: true },
  });
  return new Set(registros.filter(dizSigiloso).map(idDoDocumento));
}

/** Os jeitos em que um registro antigo pode ter o id, para a busca usar o índice. */
function formasDoId(id: string): readonly string[] {
  const semHifens = id.replaceAll('-', '');
  return [id, semHifens, `{${id}}`, `{${semHifens}}`].flatMap((forma) => [forma, forma.toUpperCase()]);
}

/**
 * O id como está no banco. Registros antigos guardaram o do endereço, que o Postgres aceita em maiúsculas,
 * sem hífens ou entre chaves. Nulo: não dá para saber de qual Documento é.
 */
function idDoDocumento({ entidade, entidadeId }: AuditLog): string | null {
  if (entidade !== DOCUMENTO || entidadeId === null) return null;
  const hex = entidadeId.trim().replace(/[{}-]/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

/** O nível na coluna e nos valores antes e depois. Até o fim de 2026 o campo era `confidencialidade`. */
function niveisGravados({ nivelAcesso, dadosAnteriores, dadosNovos }: AuditLog): readonly unknown[] {
  return [
    nivelAcesso,
    ...[dadosAnteriores, dadosNovos].flatMap((dados) => [dados?.['nivelAcesso'], dados?.['confidencialidade']]),
  ].filter((nivel) => nivel !== null && nivel !== undefined);
}

// Qualquer valor que não seja um dos dois abertos conta como Sigiloso, como o antigo CONFIDENCIAL.
const dizSigiloso = (registro: AuditLog): boolean =>
  niveisGravados(registro).some((nivel) => nivel !== NIVEL_ACESSO.PUBLICO && nivel !== NIVEL_ACESSO.RESTRITO);
