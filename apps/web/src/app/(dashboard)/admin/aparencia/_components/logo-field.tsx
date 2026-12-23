'use client';

import { useId, useRef, useState, type ChangeEvent } from 'react';
import { LOGO_FORMAT_MESSAGE, LOGO_MIME_TYPES } from '@ged/types';
import { cn } from '@/lib/utils';
import type { LogoBackground } from '@/types';
import { LOGO_LABEL } from './logos';

interface Props {
  readonly background: LogoBackground;
  /** Onde este Logo aparece. */
  readonly hint: string;
  /** Logo próprio deste fundo; `null` se não há. */
  readonly ownUrl: string | null;
  /** O que este fundo mostra; `null` é a marca padrão. */
  readonly shownUrl: string | null;
  /** Arquivo escolhido e ainda não salvo, `null` se vai ser removido, ou nada. */
  readonly pending: File | null | undefined;
  readonly onChange: (file: File | null) => void;
  readonly onDiscard: () => void;
}

/** Fundo da amostra: a superfície do Tema claro e a da barra lateral. */
const SAMPLE: Readonly<Record<LogoBackground, string>> = {
  light: 'light bg-surface text-muted-foreground',
  dark: 'dark bg-sidebar text-sidebar-muted-foreground',
};

function describe({ pending, ownUrl, shownUrl }: Pick<Props, 'pending' | 'ownUrl' | 'shownUrl'>): string {
  if (pending) return `${pending.name}: ainda não salvo.`;
  const removal = pending === null ? 'Será removido ao salvar. ' : '';
  if (ownUrl) return 'Logo em uso neste fundo.';
  return `${removal}${shownUrl ? 'Este fundo usa o outro Logo.' : 'Este fundo usa a marca da Systa.'}`;
}

export function LogoField({ background, hint, ownUrl, shownUrl, pending, onChange, onDiscard }: Props) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const label = LOGO_LABEL[background];

  function handleSelected(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    // Para o mesmo arquivo poder ser escolhido de novo.
    event.target.value = '';
    if (!file) return;
    const accepted: readonly string[] = LOGO_MIME_TYPES;
    if (!accepted.includes(file.type)) {
      setError(LOGO_FORMAT_MESSAGE);
      return;
    }
    setError(null);
    onChange(file);
  }

  /** O tipo declarado dizia imagem, mas o navegador não a abriu. */
  function rejectPending(): void {
    onDiscard();
    setError(LOGO_FORMAT_MESSAGE);
  }

  /** O botão clicado some: o foco vai para o campo, que fica. */
  function act(action: () => void): void {
    setError(null);
    action();
    inputRef.current?.focus();
  }

  const linkButton =
    'min-h-11 cursor-pointer rounded-control px-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="space-y-3">
      <div>
        <p id={`${id}-label`} className="text-sm font-medium text-foreground">
          {label}
        </p>
        {/* Duas linhas reservadas onde a coluna é estreita, para as amostras ficarem alinhadas. */}
        <p className="text-sm text-muted-foreground lg:min-h-10 xl:min-h-0">{hint}</p>
      </div>

      <div
        className={cn(
          'flex h-24 items-center justify-center rounded-card border border-border p-4',
          SAMPLE[background],
        )}
      >
        {shownUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- pode ser blob:, que next/image não carrega
          <img
            src={shownUrl}
            alt={`${label}: imagem atual`}
            onError={pending ? rejectPending : undefined}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span className="text-sm">Sem Logo</span>
        )}
      </div>

      <p id={`${id}-status`} className="break-words text-sm text-muted-foreground">
        {describe({ pending, ownUrl, shownUrl })}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {/* O campo de arquivo cobre o botão: o clique e o foco são dele. */}
        <span className="relative inline-flex min-h-11 items-center rounded-pill border border-border px-4 text-sm font-medium text-foreground hover:bg-foreground/5 has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:opacity-60">
          {ownUrl ? 'Trocar arquivo' : 'Escolher arquivo'}
          <input
            ref={inputRef}
            type="file"
            accept={LOGO_MIME_TYPES.join(',')}
            aria-label={`${label}: ${ownUrl ? 'trocar arquivo' : 'escolher arquivo'}`}
            aria-describedby={`${id}-status${error ? ` ${id}-error` : ''}`}
            onChange={handleSelected}
            className="absolute inset-0 size-full cursor-pointer opacity-0 file:cursor-pointer disabled:cursor-not-allowed"
          />
        </span>
        {pending !== undefined ? (
          <button
            type="button"
            onClick={() => act(onDiscard)}
            aria-label={`${label}: desfazer`}
            className={cn(linkButton, 'text-primary')}
          >
            Desfazer
          </button>
        ) : (
          ownUrl && (
            <button
              type="button"
              onClick={() => act(() => onChange(null))}
              aria-label={`${label}: remover`}
              className={cn(linkButton, 'text-danger')}
            >
              Remover
            </button>
          )
        )}
      </div>
    </div>
  );
}
