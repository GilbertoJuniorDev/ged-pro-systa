'use client';

import { CircleCheck, Download } from 'lucide-react';
import type { AtoDto } from '@ged/types';
import { useBaixarPdf } from '@/hooks/use-baixar-pdf';
import { quantos } from '@/lib/quantos';
import { pdfDoAto, TEXTOS_DO_ATO } from './textos-do-ato';

/** Depois do ato: o número da guia ou do termo, e o PDF. */
export function AtoRegistrado({ ato }: { readonly ato: AtoDto }) {
  const baixar = useBaixarPdf();
  const textos = TEXTOS_DO_ATO[ato.tipo];
  return (
    <div
      role="status"
      className="mb-4 flex flex-col gap-3 rounded-card border border-success/40 bg-surface p-4 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex min-w-0 items-start gap-2">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        {`${textos.registrado(ato.numero)}, com ${quantos(ato.itens, 'item', 'itens')}.`}
      </p>
      <button
        type="button"
        disabled={baixar.isPending}
        onClick={() => baixar.mutate(pdfDoAto(ato))}
        className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-pill border border-border px-4 font-medium text-foreground transition-colors hover:border-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Download className="size-4" aria-hidden="true" />
        {textos.baixar}
      </button>
    </div>
  );
}
