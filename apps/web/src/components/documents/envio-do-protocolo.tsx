'use client';

import { useEffect, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { ApiError } from '@/lib/api-client';

/** Quanto do ficheiro já saiu e, depois disso, a espera pelo registro na API. */
export function ProgressoDoEnvio({ percent }: { readonly percent: number }) {
  const enviado = percent >= 100;
  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-4 text-sm text-foreground">
        <p role="status">{enviado ? 'Registrando o documento…' : 'Enviando o documento…'}</p>
        <p className="tabular-nums" aria-hidden="true">
          {percent}%
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Envio do documento"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-pill bg-foreground/10"
      >
        <div
          className="h-full origin-left bg-primary transition-transform duration-(--motion-fast)"
          style={{ transform: `scaleX(${percent / 100})` }}
        />
      </div>
    </div>
  );
}

/** Sem resposta, ou com erro do servidor, não se sabe se registrou. */
export function podeTerRegistrado(error: unknown): boolean {
  const status = error instanceof ApiError ? error.statusCode : 0;
  return status < 400 || status >= 500;
}

/** O que houve e o que fazer. Sem resposta, ou com erro do servidor, não se sabe se registrou. */
export function explicarFalha(error: unknown): readonly [string, string] {
  const status = error instanceof ApiError ? error.statusCode : 0;
  if (status === 401) return ['Sua sessão precisou ser renovada.', 'O que você preencheu continua aqui: tente de novo.'];
  if (status === 413) return ['O servidor recusou o documento por causa do tamanho.', 'Escolha um documento menor.'];
  if (!podeTerRegistrado(error) && error instanceof ApiError) {
    return [error.message, 'O documento não foi registrado agora. O que você preencheu continua aqui.'];
  }
  return [
    status === 503 && error instanceof ApiError ? error.message : 'O servidor não respondeu como esperado.',
    'O que você preencheu continua aqui: confira a conexão e tente de novo nesta tela. Se o documento já tiver sido registrado, não será criado outra vez.',
  ];
}

/** Falha do último envio. Recebe o foco, que o botão desabilitado perdeu. */
export function FalhaDoEnvio({ error }: { readonly error: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [error]);
  const [motivo, orientacao] = explicarFalha(error);

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="flex gap-2.5 rounded-control border border-danger/30 bg-danger/10 p-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <p className="font-medium text-danger">{motivo}</p>
        <p className="text-foreground">{orientacao}</p>
      </div>
    </div>
  );
}
