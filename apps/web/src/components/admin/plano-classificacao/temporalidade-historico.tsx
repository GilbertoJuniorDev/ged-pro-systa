'use client';

import { hojeNoFusoDaInstancia } from '@ged/utils';
import type { TemporalidadeDto } from '@/types';
import { formatarDataCivil } from '@/lib/utils';
import {
  DESTINACAO_LABEL,
  EVENTO_INICIO_LABEL,
  formatarPrazo,
} from './plano-classificacao-labels';

interface Props {
  readonly versoes: readonly TemporalidadeDto[];
}

// Versões em ordem decrescente; a primeira é a vigente.
export function TemporalidadeHistorico({ versoes }: Props) {
  return (
    <ol className="space-y-3">
      {versoes.map((v, i) => (
        <li key={v.id} className="rounded-xl border border-border bg-background p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-semibold text-foreground">Versão {v.versao}</span>
            {i === 0 && (
              <span className="rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ring-success/40 text-success">
                Vigente
              </span>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm wrap-anywhere">
            <dt className="text-muted-foreground">Prazo corrente</dt>
            <dd className="text-foreground">{formatarPrazo(v.prazoCorrente, v.unidade)}</dd>
            <dt className="text-muted-foreground">Prazo intermediário</dt>
            <dd className="text-foreground">{formatarPrazo(v.prazoIntermediario, v.unidade)}</dd>
            <dt className="text-muted-foreground">Evento de início</dt>
            <dd className="text-foreground">{EVENTO_INICIO_LABEL[v.eventoInicio]}</dd>
            <dt className="text-muted-foreground">Destinação</dt>
            <dd className="text-foreground">{DESTINACAO_LABEL[v.destinacao]}</dd>
            <dt className="text-muted-foreground">Vigente desde</dt>
            <dd className="text-foreground">{formatarDataCivil(v.vigenteDesde)}</dd>
            <dt className="text-muted-foreground">Publicada em</dt>
            <dd className="text-foreground">
              {/* O dia em São Paulo, e não o de UTC. */}
              {formatarDataCivil(hojeNoFusoDaInstancia(new Date(v.createdAt)))}
              {v.publicadaPor && ` por ${v.publicadaPor}`}
            </dd>
            {v.baseLegal && (
              <>
                <dt className="text-muted-foreground">Base legal</dt>
                <dd className="text-foreground">{v.baseLegal}</dd>
              </>
            )}
            {v.observacao && (
              <>
                <dt className="text-muted-foreground">Observação</dt>
                <dd className="text-foreground">{v.observacao}</dd>
              </>
            )}
          </dl>
        </li>
      ))}
    </ol>
  );
}
