import { DOCUMENT_FASE, EVENTO_INICIO, UNIDADE_PRAZO } from '@ged/database';
import type { DocumentFase, EventoInicio, UnidadePrazo } from '@ged/database';
import { SITUACAO_DOCUMENTO } from '@ged/types';
import type { SituacaoDocumento } from '@ged/types';

// Módulo de ciclo de vida (seam S1 da spec #30): funções puras, sem acesso a banco nem a
// relógio. Recebe os dados do documento e devolve vencimentos e estado derivado.

export const ESTADO_CICLO_DE_VIDA = {
  NA_FILA: 'NA_FILA',
  CORRENTE_EM_CURSO: 'CORRENTE_EM_CURSO',
  APTO_TRANSFERENCIA: 'APTO_TRANSFERENCIA',
  INTERMEDIARIA_EM_CURSO: 'INTERMEDIARIA_EM_CURSO',
  AGUARDANDO_DESTINACAO: 'AGUARDANDO_DESTINACAO',
  // Recolhido à Fase Permanente: fim do ciclo, sem prazos a cumprir.
  PERMANENTE: 'PERMANENTE',
} as const;

// Única Fase em que um documento pode ficar apto para transferência. Exportada para que
// consultas agregadas (dashboard) usem a mesma regra que `calcularCicloDeVida`.
export const FASE_APTA_TRANSFERENCIA = DOCUMENT_FASE.CORRENTE;

export type EstadoCicloDeVida = (typeof ESTADO_CICLO_DE_VIDA)[keyof typeof ESTADO_CICLO_DE_VIDA];

// Versão da Temporalidade aplicada ao Documento (a fixada nele, não necessariamente a
// vigente da Classe: adotar a versão nova é ato explícito).
export interface TemporalidadeAplicada {
  readonly prazoCorrente: number;
  readonly prazoIntermediario: number;
  readonly unidade: UnidadePrazo;
  readonly eventoInicio: EventoInicio;
}

// Colunas `date` chegam do TypeORM como 'YYYY-MM-DD'; recém-atribuídas em memória, como Date.
type DataCalendario = Date | string;

export interface CicloDeVidaInput {
  readonly fase: DocumentFase;
  // Desde quando o Documento está na Fase atual. Na Intermediária é a data da
  // transferência, início do prazo intermediário.
  readonly faseDesde: DataCalendario;
  readonly dataDocumento: DataCalendario;
  // Encerramento do Dossiê (ou, num Dossiê ainda aberto, o do seu Arquivo); `null` enquanto
  // aberto (ou depois de reaberto): a contagem por ENCERRAMENTO_DOSSIE ainda não começou.
  readonly dataEncerramento: DataCalendario | null;
  // `null` = documento sem Classe/Temporalidade: na fila, sem contagem de prazo.
  readonly temporalidade: TemporalidadeAplicada | null;
}

export interface CicloDeVida {
  readonly estado: EstadoCicloDeVida;
  readonly vencimentoCorrente: Date | null;
  readonly vencimentoIntermediario: Date | null;
  readonly aptoTransferencia: boolean;
  readonly aguardandoDestinacao: boolean;
}

// Situação (RED): no lugar da Fase, o Documento é Arquivado quando seu Dossiê ou o Arquivo
// desse Dossiê foi encerrado, e Ativo caso contrário. Derivada; não é coluna. Os valores
// vêm de @ged/types (fonte única, compartilhada com o web).
export { SITUACAO_DOCUMENTO };
export type { SituacaoDocumento };

export function situacaoDoDocumento(dataEncerramento: DataCalendario | null): SituacaoDocumento {
  return dataEncerramento === null ? SITUACAO_DOCUMENTO.ATIVO : SITUACAO_DOCUMENTO.ARQUIVADO;
}

export function calcularCicloDeVida(input: CicloDeVidaInput, agora: Date): CicloDeVida {
  const { temporalidade } = input;
  if (temporalidade === null) {
    return {
      estado: ESTADO_CICLO_DE_VIDA.NA_FILA,
      vencimentoCorrente: null,
      vencimentoIntermediario: null,
      aptoTransferencia: false,
      aguardandoDestinacao: false,
    };
  }

  const inicioCorrente =
    temporalidade.eventoInicio === EVENTO_INICIO.ENCERRAMENTO_DOSSIE
      ? input.dataEncerramento
      : input.dataDocumento;
  const vencimentoCorrente =
    inicioCorrente === null
      ? null
      : adicionarPrazo(inicioCorrente, temporalidade.prazoCorrente, temporalidade.unidade);

  if (input.fase === DOCUMENT_FASE.PERMANENTE) {
    return {
      estado: ESTADO_CICLO_DE_VIDA.PERMANENTE,
      vencimentoCorrente,
      vencimentoIntermediario: null,
      aptoTransferencia: false,
      aguardandoDestinacao: false,
    };
  }

  if (input.fase === DOCUMENT_FASE.INTERMEDIARIA) {
    const inicio = inicioDoIntermediario(input.faseDesde, vencimentoCorrente);
    const vencimentoIntermediario =
      inicio && adicionarPrazo(inicio, temporalidade.prazoIntermediario, temporalidade.unidade);
    const aguardandoDestinacao =
      vencimentoIntermediario !== null && agora.getTime() >= vencimentoIntermediario.getTime();
    return {
      estado: aguardandoDestinacao
        ? ESTADO_CICLO_DE_VIDA.AGUARDANDO_DESTINACAO
        : ESTADO_CICLO_DE_VIDA.INTERMEDIARIA_EM_CURSO,
      vencimentoCorrente,
      vencimentoIntermediario,
      aptoTransferencia: false,
      aguardandoDestinacao,
    };
  }

  const aptoTransferencia =
    input.fase === FASE_APTA_TRANSFERENCIA &&
    vencimentoCorrente !== null &&
    agora.getTime() >= vencimentoCorrente.getTime();
  return {
    estado: aptoTransferencia
      ? ESTADO_CICLO_DE_VIDA.APTO_TRANSFERENCIA
      : ESTADO_CICLO_DE_VIDA.CORRENTE_EM_CURSO,
    vencimentoCorrente,
    vencimentoIntermediario: null,
    aptoTransferencia,
    aguardandoDestinacao: false,
  };
}

/**
 * O prazo intermediário conta da transferência (ato humano). Se ela foi antes do fim do prazo corrente, conta
 * do fim dele: antecipar a transferência não encurta a guarda. Sem prazo corrente a correr (Dossiê aberto),
 * também não começou.
 */
export function inicioDoIntermediario(faseDesde: DataCalendario, vencimentoCorrente: Date | null): Date | null {
  const transferencia = new Date(faseDesde);
  return vencimentoCorrente && (transferencia > vencimentoCorrente ? transferencia : vencimentoCorrente);
}

function adicionarPrazo(date: DataCalendario, prazo: number, unidade: UnidadePrazo): Date {
  return adicionarMeses(date, unidade === UNIDADE_PRAZO.ANOS ? prazo * 12 : prazo);
}

function adicionarMeses(date: DataCalendario, meses: number): Date {
  // Colunas `date` chegam do TypeORM/pg como 'YYYY-MM-DD' (só quando o valor acabou de ser
  // atribuído em memória é que ainda é um Date). `new Date('2026-01-01')` e um Date à
  // meia-noite UTC dão o mesmo dia-calendário UTC, então normaliza para Date primeiro.
  const base = typeof date === 'string' ? new Date(date) : date;
  // Usar getMonth/setMonth locais corromperia o resultado em servidor com fuso atrás de UTC
  // (deploy no Brasil, UTC-3): a meia-noite UTC é o dia anterior no horário local e somar
  // meses pelos campos locais pode empurrar o resultado um dia perto da virada de mês.
  // Operar em UTC mantém o cálculo determinístico independentemente do TZ do servidor.
  const result = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  result.setUTCMonth(result.getUTCMonth() + meses);
  return result;
}
