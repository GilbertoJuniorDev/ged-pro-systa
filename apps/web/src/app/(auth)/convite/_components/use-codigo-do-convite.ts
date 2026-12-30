'use client';

import { useEffect, useState } from 'react';

const lerCodigo = (): string => new URLSearchParams(window.location.hash.slice(1)).get('codigo') ?? '';

/**
 * O código do link, que vem depois do `#` para não chegar a servidor nenhum. Sai do endereço assim que é
 * lido: não fica no histórico, nem no que a tela informa quando há um erro. `undefined` até ser lido.
 */
export function useCodigoDoConvite(): string | undefined {
  const [codigo, setCodigo] = useState<string>();

  useEffect(() => {
    const ler = () => {
      const lido = lerCodigo();
      // Um efeito que roda de novo já não acha o código no endereço.
      setCodigo((atual) => lido || (atual ?? ''));
      if (lido) window.history.replaceState(window.history.state, '', window.location.pathname);
    };
    ler();
    // Colar outro link na mesma aba só muda o que vem depois do `#`.
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, []);

  return codigo;
}
