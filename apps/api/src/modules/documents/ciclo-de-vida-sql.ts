import { DOCUMENT_FASE, EVENTO_INICIO, UNIDADE_PRAZO } from '@ged/database';
import { FASE_APTA_TRANSFERENCIA } from './ciclo-de-vida';

// `calcularCicloDeVida` (ciclo-de-vida.ts) em SQL, para filtrar e contar sem carregar os
// Documentos. Mesmas premissas de DocumentsService.toResponseDto: a versão de Temporalidade
// fixada no Documento; e o encerramento do Dossiê ou, com ele aberto, o do seu Arquivo.
// O db-spec do Dashboard compara os dois. Some `cicloDeVidaSqlParams()` aos binds da consulta.

// Data + prazo, como `adicionarMeses`: o dia que não existe no mês de chegada passa ao seguinte
// (31/01 + 1 mês = 03/03), enquanto `data + intervalo` do Postgres pararia no fim do mês.
function vencimento(data: string, prazo: 'prazo_corrente' | 'prazo_intermediario'): string {
  const meses = `t.${prazo} * (CASE WHEN t.unidade = '${UNIDADE_PRAZO.ANOS}' THEN 12 ELSE 1 END)`;
  return `(date_trunc('month', CAST(${data} AS timestamp))
    + make_interval(months => ${meses})
    + make_interval(days => CAST(EXTRACT(DAY FROM ${data}) AS int) - 1))`;
}

// O vencimento é a meia-noite UTC do dia, qualquer que seja o fuso da sessão do banco.
const AGORA = `(CAST(:agoraDoCiclo AS timestamptz) AT TIME ZONE 'UTC')`;

// `arquivos.data_encerramento` é `timestamp` sem fuso, gravado e lido pelo driver no fuso do
// processo; `adicionarMeses` usa o dia UTC desse instante.
const ENCERRAMENTO_DO_ARQUIVO = `CAST(a.data_encerramento
      AT TIME ZONE CAST(:fusoDoProcesso AS text) AT TIME ZONE 'UTC' AS date)`;

// Com `d` e `a`, o Dossiê e o Arquivo do Documento. Nulo: Dossiê aberto, ou avulso por encerramento.
const inicioDoCorrente = (documentAlias: string): string => `(CASE WHEN t.evento_inicio = '${EVENTO_INICIO.DATA_DOCUMENTO}'
    THEN ${documentAlias}.data_documento
    ELSE COALESCE(d.data_encerramento, ${ENCERRAMENTO_DO_ARQUIVO}) END)`;

/** `aptoTransferencia`. Início nulo nunca conta. */
export function aptoTransferenciaSqlFragment(documentAlias = 'document'): string {
  return `(${documentAlias}.fase = '${FASE_APTA_TRANSFERENCIA}' AND EXISTS (
    SELECT 1 FROM temporalidades t
    LEFT JOIN dossies d ON d.id = ${documentAlias}.dossie_id
    LEFT JOIN arquivos a ON a.id = d.arquivo_id
    WHERE t.id = ${documentAlias}.temporalidade_id
      AND ${vencimento(inicioDoCorrente(documentAlias), 'prazo_corrente')} <= ${AGORA}
  ))`;
}

/** `aguardandoDestinacao`: conta como `inicioDoIntermediario`. Início nulo nunca conta. */
export function aguardandoDestinacaoSqlFragment(documentAlias = 'document'): string {
  const corrente = inicioDoCorrente(documentAlias);
  // GREATEST ignora nulos: por isso a condição à parte.
  const inicio = `GREATEST(CAST(${documentAlias}.fase_desde AS timestamp), ${vencimento(corrente, 'prazo_corrente')})`;
  return `(${documentAlias}.fase = '${DOCUMENT_FASE.INTERMEDIARIA}' AND EXISTS (
    SELECT 1 FROM temporalidades t
    LEFT JOIN dossies d ON d.id = ${documentAlias}.dossie_id
    LEFT JOIN arquivos a ON a.id = d.arquivo_id
    WHERE t.id = ${documentAlias}.temporalidade_id
      AND ${corrente} IS NOT NULL
      AND ${vencimento(inicio, 'prazo_intermediario')} <= ${AGORA}
  ))`;
}

export function cicloDeVidaSqlParams(agora: Date = new Date()): {
  readonly agoraDoCiclo: string;
  readonly fusoDoProcesso: string;
} {
  return {
    agoraDoCiclo: agora.toISOString(),
    fusoDoProcesso: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
