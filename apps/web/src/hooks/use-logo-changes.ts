'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LogoChanges } from '@/hooks/use-appearance';
import type { LogoBackground } from '@/types';

type Previews = Readonly<Partial<Record<LogoBackground, string>>>;

export interface LogoDraft {
  readonly changes: LogoChanges;
  /** URL `blob:` de cada arquivo escolhido, para a prévia. */
  readonly previews: Previews;
  readonly isDirty: boolean;
  /** Arquivo novo, ou `null` para remover o que está salvo. */
  readonly change: (background: LogoBackground, file: File | null) => void;
  /** Esquece a mudança: volta ao que está salvo. */
  readonly discard: (backgrounds: readonly LogoBackground[]) => void;
}

/** Logos escolhidos ou removidos e ainda não salvos. Revoga cada URL `blob:` que cria. */
export function useLogoChanges(): LogoDraft {
  const [changes, setChanges] = useState<LogoChanges>({});
  const [previews, setPreviews] = useState<Previews>({});
  const urls = useRef<Partial<Record<LogoBackground, string>>>({});

  const setPreview = useCallback((background: LogoBackground, file: File | null | undefined) => {
    const old = urls.current[background];
    if (old !== undefined) URL.revokeObjectURL(old);
    urls.current = { ...urls.current, [background]: file ? URL.createObjectURL(file) : undefined };
    setPreviews(urls.current);
  }, []);

  const change = useCallback(
    (background: LogoBackground, file: File | null) => {
      setPreview(background, file);
      setChanges((current) => ({ ...current, [background]: file }));
    },
    [setPreview],
  );

  const discard = useCallback(
    (backgrounds: readonly LogoBackground[]) => {
      for (const background of backgrounds) {
        setPreview(background, undefined);
        setChanges((current) => ({ ...current, [background]: undefined }));
      }
    },
    [setPreview],
  );

  useEffect(
    () => () => {
      for (const url of Object.values(urls.current)) {
        if (url) URL.revokeObjectURL(url);
      }
    },
    [],
  );

  const isDirty = Object.values(changes).some((file) => file !== undefined);
  return { changes, previews, isDirty, change, discard };
}
