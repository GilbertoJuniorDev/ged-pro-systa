'use client';

import { useEffect, useState } from 'react';

/** Depois do `#`; ou, nos links de senha enviados por versões anteriores, depois do `?`. */
function lerCodigo(nome: string): string {
  const { hash, search } = window.location;
  return new URLSearchParams(hash.slice(1)).get(nome) ?? new URLSearchParams(search).get(nome) ?? '';
}

/**
 * O código do link de um e-mail, que vem depois do `#` para não chegar a servidor nenhum. Sai do
 * endereço assim que é lido: não fica no histórico, nem no que a tela informa quando há um erro.
 * `undefined` até ser lido.
 */
export function useCodigoDoLink(nome: string): string | undefined {
  const [codigo, setCodigo] = useState<string>();

  useEffect(() => {
    const ler = () => {
      const lido = lerCodigo(nome);
      // Um efeito que roda de novo já não acha o código no endereço.
      setCodigo((atual) => lido || (atual ?? ''));
      if (lido) window.history.replaceState(window.history.state, '', window.location.pathname);
    };
    ler();
    // Colar outro link na mesma aba só muda o que vem depois do `#`.
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, [nome]);

  return codigo;
}
