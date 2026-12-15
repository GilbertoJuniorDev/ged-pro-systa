import { DOCUMENT_FASE } from '@ged/database';
import type { DocumentFase } from '@ged/database';

// Módulo de ciclo de vida (seam S1 da spec #30): funções puras, sem acesso a banco nem a
// relógio. Recebe os dados do documento e devolve vencimentos e estado derivado.

export const ESTADO_CICLO_DE_VIDA = {
  NA_FILA: 'NA_FILA',
  CORRENTE_EM_CURSO: 'CORRENTE_EM_CURSO',
  APTO_TRANSFERENCIA: 'APTO_TRANSFERENCIA',
  INTERMEDIARIO_EM_CURSO: 'INTERMEDIARIO_EM_CURSO',
  AGUARDANDO_DESTINACAO: 'AGUARDANDO_DESTINACAO',
} as const;

// Única Fase em que um documento pode ficar apto para transferência. Exportada para que
// consultas agregadas (dashboard) usem a mesma regra que `calcularCicloDeVida`.
export const FASE_APTA_TRANSFERENCIA = DOCUMENT_FASE.CORRENTE;

export type EstadoCicloDeVida = (typeof ESTADO_CICLO_DE_VIDA)[keyof typeof ESTADO_CICLO_DE_VIDA];

export interface PrazosGuarda {
  readonly correnteMeses: number;
  readonly intermediarioMeses: number;
}

export interface CicloDeVidaInput {
  readonly fase: DocumentFase;
  // Colunas `date` chegam do TypeORM como 'YYYY-MM-DD'; recém-atribuídas em memória, como Date.
  readonly faseCorrenteDesde: Date | string;
  readonly faseIntermediarioDesde: Date | string | null;
  // `null` = documento sem série/Classe: na fila, sem contagem de prazo.
  readonly prazos: PrazosGuarda | null;
}

export interface CicloDeVida {
  readonly estado: EstadoCicloDeVida;
  readonly vencimentoCorrente: Date | null;
  readonly vencimentoIntermediario: Date | null;
  readonly aptoTransferencia: boolean;
}

export function calcularCicloDeVida(input: CicloDeVidaInput, agora: Date): CicloDeVida {
  if (input.prazos === null) {
    return {
      estado: ESTADO_CICLO_DE_VIDA.NA_FILA,
      vencimentoCorrente: null,
      vencimentoIntermediario: null,
      aptoTransferencia: false,
    };
  }

  const vencimentoCorrente = adicionarMeses(input.faseCorrenteDesde, input.prazos.correnteMeses);
  // O prazo intermediário conta a partir da transferência (ato humano), não do fim do corrente.
  const vencimentoIntermediario =
    input.faseIntermediarioDesde === null
      ? null
      : adicionarMeses(input.faseIntermediarioDesde, input.prazos.intermediarioMeses);

  if (input.fase === DOCUMENT_FASE.INTERMEDIARIO) {
    const aguardandoDestinacao =
      vencimentoIntermediario !== null && agora.getTime() >= vencimentoIntermediario.getTime();
    return {
      estado: aguardandoDestinacao
        ? ESTADO_CICLO_DE_VIDA.AGUARDANDO_DESTINACAO
        : ESTADO_CICLO_DE_VIDA.INTERMEDIARIO_EM_CURSO,
      vencimentoCorrente,
      vencimentoIntermediario,
      aptoTransferencia: false,
    };
  }

  const aptoTransferencia =
    input.fase === FASE_APTA_TRANSFERENCIA && agora.getTime() >= vencimentoCorrente.getTime();
  return {
    estado: aptoTransferencia
      ? ESTADO_CICLO_DE_VIDA.APTO_TRANSFERENCIA
      : ESTADO_CICLO_DE_VIDA.CORRENTE_EM_CURSO,
    vencimentoCorrente,
    vencimentoIntermediario,
    aptoTransferencia,
  };
}

function adicionarMeses(date: Date | string, meses: number): Date {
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
