import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, IsNull, type EntityManager, type ObjectLiteral } from 'typeorm';
import { Avaliacao, DESTINACAO_FINAL, DOCUMENT_FASE, Document, Dossie, NIVEL_ACESSO, type NivelAcesso } from '@ged/database';
import { DECISAO_AVALIACAO, TIPO_ITEM, type ItemRef } from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { temNoDepartamento, type Acesso } from '../../acesso/acesso';
import { arquivosVisiveisSql, podeNoDossie } from '../../acesso/acesso-ao-arquivo-e-dossie';
import { documentosVisiveisSql } from '../../acesso/acesso-ao-documento';
import {
  aguardandoDestinacaoSqlFragment,
  aptoTransferenciaSqlFragment,
  cicloDeVidaSqlParams,
} from '../../documents/ciclo-de-vida-sql';
import { DOCUMENT_RELATIONS } from '../../documents/interfaces/document-repository.interface';
import type { ItemDaGestao } from './item-da-gestao';

export const ITENS_DA_GESTAO_REPOSITORY = 'ITENS_DA_GESTAO_REPOSITORY';

/** Quais itens uma tela lista. */
export type RecorteDeItens =
  | 'PARA_ELIMINACAO'
  | 'PARA_RECOLHIMENTO'
  | 'ENVIADOS'
  | 'A_TRANSFERIR'
  | 'APTOS_A_TRANSFERIR'
  | 'A_RECOLHER'
  | 'PARA_LISTAGEM';

export interface ConsultaDeItens {
  readonly recorte: RecorteDeItens;
  readonly departamentoId: string;
  readonly classeId?: string;
  readonly page?: number;
  readonly limit?: number;
}

export interface PaginaDeItensDaGestao {
  readonly itens: readonly ItemDaGestao[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface DocumentoNoRetrato {
  readonly id: string;
  readonly nivelAcesso: NivelAcesso;
}

export interface IItensDaGestaoRepository {
  pagina(consulta: ConsultaDeItens, acesso: Acesso): Promise<PaginaDeItensDaGestao>;
  /** Na ordem pedida. O que não existe, está na Lixeira ou a pessoa não vê fica de fora. */
  carregar(manager: EntityManager, refs: readonly ItemRef[], acesso: Acesso): Promise<ItemDaGestao[]>;
  /** Dos Documentos guardados na cópia de um ato, os que a pessoa pode ver, também os que já saíram do Acervo. */
  visiveisNoRetrato(documentos: readonly DocumentoNoRetrato[], departamentoId: string, acesso: Acesso): Promise<ReadonlySet<string>>;
  /** Nada nestes itens muda, nem entra neles, até o fim da transação. Chame antes de `carregar`. */
  travar(manager: EntityManager, refs: readonly ItemRef[]): Promise<void>;
}

const AVALIAVEL = 'i.intermediaria AND i.cumpriu';
const decidido = (decisao: string): string => `av.decisao = '${decisao}'`;
// Prorrogado, volta à fila no dia combinado.
const NA_FILA = `(av.decisao IS DISTINCT FROM '${DECISAO_AVALIACAO.PRORROGAR}' OR av.prorrogado_ate <= CAST(:hoje AS date))`;

const CONDICAO: Readonly<Record<Exclude<RecorteDeItens, 'ENVIADOS'>, string>> = {
  PARA_ELIMINACAO: `${AVALIAVEL} AND ${NA_FILA} AND i.elimina AND av.decisao IS DISTINCT FROM '${DECISAO_AVALIACAO.PERMANENTE}'`,
  PARA_RECOLHIMENTO: `${AVALIAVEL} AND ${NA_FILA} AND (NOT i.elimina OR ${decidido(DECISAO_AVALIACAO.PERMANENTE)})`,
  A_TRANSFERIR: 'i.corrente',
  APTOS_A_TRANSFERIR: 'i.corrente AND i.apto',
  A_RECOLHER: `${AVALIAVEL} AND ${decidido(DECISAO_AVALIACAO.PERMANENTE)}`,
  PARA_LISTAGEM: `${AVALIAVEL} AND i.elimina AND ${decidido(DECISAO_AVALIACAO.ELIMINAR)} AND NOT EXISTS (
    SELECT 1 FROM listagem_itens li WHERE li.em_andamento AND li.item_tipo = i.tipo AND li.item_id = i.id
  )`,
};

// Uma linha por Dossiê ou avulso, com o que vale para todos os Documentos dele fora da Lixeira.
const RESUMO = `
  bool_or(document.fase = '${DOCUMENT_FASE.CORRENTE}') AS corrente,
  bool_or(document.fase = '${DOCUMENT_FASE.INTERMEDIARIA}') AS intermediaria,
  bool_and(document.fase = '${DOCUMENT_FASE.PERMANENTE}' OR ${aguardandoDestinacaoSqlFragment()}) AS cumpriu,
  bool_and(document.fase <> '${DOCUMENT_FASE.CORRENTE}' OR ${aptoTransferenciaSqlFragment()}) AS apto,
  bool_and(document.fase <> '${DOCUMENT_FASE.PERMANENTE}' AND COALESCE(tv.destinacao = '${DESTINACAO_FINAL.ELIMINACAO}', false)) AS elimina,
  array_agg(document.id) AS documentos`;

const itensSql = (visivel: string): string => `
  SELECT '${TIPO_ITEM.DOSSIE}' AS tipo, x.id, x.nome, x.classe_id, ${RESUMO}
  FROM dossies x
  JOIN documents document ON document.dossie_id = x.id AND document.excluido_em IS NULL
  LEFT JOIN temporalidades tv ON tv.id = document.temporalidade_id
  WHERE x.departamento_id = :departamentoId
  GROUP BY x.id
  UNION ALL
  SELECT '${TIPO_ITEM.DOCUMENTO}', document.id, document.nome, document.classe_id, ${RESUMO}
  FROM documents document
  LEFT JOIN temporalidades tv ON tv.id = document.temporalidade_id
  WHERE document.departamento_id = :departamentoId AND document.dossie_id IS NULL
    AND document.excluido_em IS NULL AND ${visivel}
  GROUP BY document.id`;

const enviadosSql = (visivel: string): string => `
  SELECT '${TIPO_ITEM.DOCUMENTO}' AS tipo, document.id, document.nome
  FROM envios_para_avaliacao e
  JOIN documents document ON document.id = e.document_id
  WHERE e.resolvido_em IS NULL AND document.departamento_id = :departamentoId
    AND document.excluido_em IS NULL AND document.fase <> '${DOCUMENT_FASE.PERMANENTE}' AND ${visivel}`;

interface LinhaDeItem extends ItemRef {
  readonly total: string;
}

@Injectable()
export class ItensDaGestaoRepository implements IItensDaGestaoRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async pagina(consulta: ConsultaDeItens, acesso: Acesso): Promise<PaginaDeItensDaGestao> {
    const page = consulta.page ?? 1;
    const limit = Math.min(consulta.limit ?? 20, 100);
    const visivel = documentosVisiveisSql(acesso);
    const escolhidos =
      consulta.recorte === 'ENVIADOS'
        ? enviadosSql(visivel.sql)
        : `SELECT i.tipo, i.id, i.nome FROM (${itensSql(visivel.sql)}) i
           LEFT JOIN avaliacoes av ON av.item_tipo = i.tipo AND av.item_id = i.id AND av.substituida_em IS NULL
             AND i.documentos <@ av.documentos
           WHERE ${CONDICAO[consulta.recorte]}
             ${consulta.classeId === undefined ? '' : 'AND i.classe_id = :classeId'}`;
    const parametros = {
      ...visivel.parametros,
      ...cicloDeVidaSqlParams(),
      hoje: hojeNoFusoDaInstancia(),
      departamentoId: consulta.departamentoId,
      classeId: consulta.classeId,
      quantos: limit,
      pular: (page - 1) * limit,
    };
    const { manager } = this.dataSource;
    // O total vem à parte: uma página depois da última ainda diz quantos são.
    const [{ total }] = await this.consultar<{ total: string }>(
      manager, `SELECT COUNT(*) AS total FROM (${escolhidos}) e`, parametros,
    ) as [{ total: string }];
    const linhas = await this.consultar<LinhaDeItem>(
      manager,
      `SELECT tipo, id FROM (${escolhidos}) e ORDER BY nome, tipo, id LIMIT :quantos OFFSET :pular`,
      parametros,
    );
    return { itens: await this.carregar(manager, linhas, acesso), total: Number(total), page, limit };
  }

  async travar(manager: EntityManager, refs: readonly ItemRef[]): Promise<void> {
    const { dossieIds, documentIds } = porTipo(refs);
    // Sempre Dossiê e depois Documento, cada um por id: dois lotes não travam um ao outro. Com o Dossiê
    // travado, a chave estrangeira segura quem fosse pôr um Documento nele.
    await manager.query('SELECT id FROM dossies WHERE id = ANY($1) ORDER BY id FOR UPDATE', [dossieIds]);
    await manager.query(
      'SELECT id FROM documents WHERE dossie_id = ANY($1) OR id = ANY($2) ORDER BY id FOR UPDATE',
      [dossieIds, documentIds],
    );
  }

  async carregar(manager: EntityManager, refs: readonly ItemRef[], acesso: Acesso): Promise<ItemDaGestao[]> {
    if (refs.length === 0) return [];
    const { dossieIds, documentIds } = porTipo(refs);
    const [dossies, documentos] = [
      await manager.find(Dossie, { where: { id: In(dossieIds) }, relations: { classe: true } }),
      await manager.find(Document, {
        where: [
          { dossieId: In(dossieIds), excluidoEm: IsNull() },
          { id: In(documentIds), excluidoEm: IsNull() },
        ],
        relations: DOCUMENT_RELATIONS,
        order: { dataDocumento: 'ASC', numeroProtocolo: 'ASC' },
      }),
    ];
    const visiveis = await this.visiveis(manager, documentos, acesso);
    const ids = refs.map(({ id }) => id);
    const avaliacoes = await manager.find(Avaliacao, { where: { itemId: In(ids), substituidaEm: IsNull() } });
    const emListagem = await this.emListagem(manager, ids);
    const locais = await this.locais(manager, ids, dossies, acesso);

    return refs.flatMap(({ tipo, id }): ItemDaGestao[] => {
      const avaliacao = avaliacoes.find((a) => a.itemTipo === tipo && a.itemId === id);
      const vale = (dele: readonly Document[]) => (avaliacao && dele.every((d) => avaliacao.documentos.includes(d.id)) ? avaliacao : null);
      const comum = {
        tipo,
        id,
        visiveis,
        emListagem: emListagem.has(chaveDe({ tipo, id })),
        localizacao: locais.get(chaveDe({ tipo, id })) ?? null,
      };
      if (tipo === TIPO_ITEM.DOSSIE) {
        const dossie = dossies.find((d) => d.id === id);
        const dele = documentos.filter((d) => d.dossieId === id);
        if (!dossie || dele.length === 0 || !podeNoDossie(acesso, 'VISUALIZAR', dossie)) return [];
        return [{
          ...comum, nome: dossie.nome, numeroProtocolo: null, departamentoId: dossie.departamentoId,
          dossie, dentroDeDossie: false, classe: dossie.classe, documentos: dele, avaliacao: vale(dele),
        }];
      }
      const documento = documentos.find((d) => d.id === id);
      if (!documento || !visiveis.has(id)) return [];
      return [{
        ...comum, nome: documento.nome, numeroProtocolo: documento.numeroProtocolo, departamentoId: documento.departamentoId,
        dossie: documento.dossie, dentroDeDossie: documento.dossieId !== null,
        classe: documento.dossie ? documento.dossie.classe : documento.classe, documentos: [documento],
        avaliacao: vale([documento]),
      }];
    });
  }

  async visiveisNoRetrato(
    documentos: readonly DocumentoNoRetrato[],
    departamentoId: string,
    acesso: Acesso,
  ): Promise<ReadonlySet<string>> {
    const { sql, parametros } = documentosVisiveisSql(acesso);
    const linhas = await this.consultar<{ id: string; ve: boolean }>(
      this.dataSource.manager,
      `SELECT document.id, (${sql}) IS TRUE AS ve FROM documents document WHERE document.id = ANY(:ids)`,
      { ...parametros, ids: documentos.map(({ id }) => id) },
    );
    const agora = new Map(linhas.map(({ id, ve }) => [id, ve]));
    // O que saiu do Acervo não tem mais liberações: é Sigiloso se era no ato ou quando saiu.
    const apagados: { document_id: string }[] = await this.dataSource.manager.query(
      'SELECT document_id FROM sigilosos_apagados WHERE document_id = ANY($1)',
      [documentos.flatMap(({ id }) => (agora.has(id) ? [] : [id]))],
    );
    const sigilosos = new Set(apagados.map(({ document_id }) => document_id));
    const via = ({ id, nivelAcesso }: DocumentoNoRetrato): boolean =>
      (nivelAcesso !== NIVEL_ACESSO.SIGILOSO && !sigilosos.has(id)) || temNoDepartamento(acesso, 'ACESSAR_SIGILOSOS', departamentoId);
    return new Set(documentos.filter((documento) => agora.get(documento.id) ?? via(documento)).map(({ id }) => id));
  }

  private async visiveis(manager: EntityManager, documentos: readonly Document[], acesso: Acesso): Promise<ReadonlySet<string>> {
    const { sql, parametros } = documentosVisiveisSql(acesso);
    const linhas = await this.consultar<{ id: string }>(
      manager,
      `SELECT document.id FROM documents document WHERE document.id = ANY(:ids) AND ${sql}`,
      { ...parametros, ids: documentos.map(({ id }) => id) },
    );
    return new Set(linhas.map(({ id }) => id));
  }

  private async emListagem(manager: EntityManager, ids: readonly string[]): Promise<ReadonlySet<string>> {
    const linhas: ItemRef[] = await manager.query(
      'SELECT item_tipo AS tipo, item_id AS id FROM listagem_itens WHERE em_andamento AND item_id = ANY($1)',
      [ids],
    );
    return new Set(linhas.map(chaveDe));
  }

  // Para onde a última Guia ou Termo o levou; senão, o Endereçamento do Arquivo, para quem vê o Arquivo.
  private async locais(
    manager: EntityManager,
    ids: readonly string[],
    dossies: readonly Dossie[],
    acesso: Acesso,
  ): Promise<ReadonlyMap<string, string>> {
    const arquivoVisivel = arquivosVisiveisSql(acesso);
    const doArquivo = await this.consultar<{ id: string; local: string }>(
      manager,
      `WITH RECURSIVE caminho AS (
         SELECT x.id AS dossie_id, n.pai_id, n.nome, 0 AS nivel
         FROM dossies x JOIN arquivos arquivo ON arquivo.id = x.arquivo_id JOIN enderecamentos n ON n.id = arquivo.enderecamento_id
         WHERE x.id = ANY(:dossieIds) AND ${arquivoVisivel.sql}
         UNION ALL
         SELECT c.dossie_id, pai.pai_id, pai.nome, c.nivel + 1 FROM caminho c JOIN enderecamentos pai ON pai.id = c.pai_id
       )
       SELECT dossie_id AS id, string_agg(nome, ' / ' ORDER BY nivel DESC) AS local FROM caminho GROUP BY dossie_id`,
      { ...arquivoVisivel.parametros, dossieIds: dossies.map(({ id }) => id) },
    );
    const doAto: (ItemRef & { local: string })[] = await manager.query(
      `SELECT DISTINCT ON (ai.item_tipo, ai.item_id) ai.item_tipo AS tipo, ai.item_id AS id, a.nova_localizacao AS local
       FROM ato_itens ai JOIN atos a ON a.id = ai.ato_id
       WHERE ai.item_id = ANY($1) AND a.nova_localizacao IS NOT NULL
       ORDER BY ai.item_tipo, ai.item_id, a.registrado_em DESC`,
      [ids],
    );
    return new Map([
      ...doArquivo.map(({ id, local }) => [chaveDe({ tipo: TIPO_ITEM.DOSSIE, id }), local] as const),
      ...doAto.map(({ tipo, id, local }) => [chaveDe({ tipo, id }), local] as const),
    ]);
  }

  /** Uma consulta com parâmetros pelo nome, como os fragmentos de acesso e de prazo os trazem. */
  private consultar<T>(manager: EntityManager, sql: string, parametros: ObjectLiteral): Promise<T[]> {
    const [consulta, valores] = this.dataSource.driver.escapeQueryWithParameters(sql, parametros, {});
    return manager.query(consulta, valores);
  }
}

export const chaveDe = ({ tipo, id }: ItemRef): string => `${tipo}:${id}`;

function porTipo(refs: readonly ItemRef[]): { readonly dossieIds: string[]; readonly documentIds: string[] } {
  const ids = (procurado: ItemRef['tipo']) => refs.flatMap(({ tipo, id }) => (tipo === procurado ? [id] : []));
  return { dossieIds: ids(TIPO_ITEM.DOSSIE), documentIds: ids(TIPO_ITEM.DOCUMENTO) };
}
