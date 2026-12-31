'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

type Campo = HTMLInputElement | HTMLTextAreaElement;

interface Digitado {
  readonly campo: Campo;
  readonly valor: string;
}

const DE_ESCOLHA: readonly string[] = ['checkbox', 'radio', 'hidden', 'submit', 'button'];

const temAnexo = (campo: Campo): boolean => campo instanceof HTMLInputElement && (campo.files?.length ?? 0) > 0;

const mudado = (campo: Campo): boolean =>
  campo.type === 'file' ? temAnexo(campo) : !DE_ESCOLHA.includes(campo.type) && campo.value !== campo.defaultValue;

/** Como se a pessoa escrevesse agora: o React só ouve um valor que ele mesmo não pôs. */
function escrever(campo: Campo, valor: string): void {
  const tipo = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(tipo.prototype, 'value')?.set?.call(campo, valor);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
}

function devolverValor(campo: Campo, valor: string): void {
  if (campo.type === 'file') {
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  // Duas vezes: a primeira dá vida ao trecho da página que ainda não a tinha, e a segunda traz o valor.
  escrever(campo, valor === '' ? ' ' : '');
  escrever(campo, valor);
}

/**
 * Numa máquina ou rede lenta, os campos aparecem antes de a tela estar viva. Sem isto, o que a pessoa escreve
 * neles nesse tempo sumiria quando o React assume a página. Vem antes de tudo no `<body>`: lê os campos antes que
 * os outros componentes ponham neles o valor inicial, e depois devolve a cada um o que tinha.
 */
export function DigitadoAntes(): null {
  const digitados = useRef<readonly Digitado[]>([]);

  useLayoutEffect(() => {
    digitados.current = [...document.querySelectorAll<Campo>('input, textarea')]
      .filter(mudado)
      .map((campo) => ({ campo, valor: campo.value }));
  }, []);

  useEffect(() => {
    const devolver = digitados.current;
    digitados.current = [];
    // Depois dos efeitos dos outros componentes, que também podem pôr um valor no campo.
    queueMicrotask(() => {
      for (const { campo, valor } of devolver) devolverValor(campo, valor);
    });
  }, []);

  return null;
}
