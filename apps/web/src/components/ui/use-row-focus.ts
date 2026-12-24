'use client';

import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react';

interface FocusedRow {
  readonly id: string;
  readonly index: number;
  readonly element: HTMLElement;
}

const ROW = 'tr[data-row-id]';

/**
 * Quando a linha (ou o botão) que tinha o foco sai da lista, depois de excluir, restaurar ou
 * classificar, o foco vai para o menu da linha que ocupou o lugar dela; sem linhas, para a
 * própria tabela. Sem isto ele cairia no início da página. `ids` é `undefined` enquanto a lista
 * carrega ou falha. Se o usuário já levou o foco para outro lugar, nada acontece.
 */
export function useRowFocus(ids: readonly string[] | undefined): {
  readonly tableRef: RefObject<HTMLTableElement | null>;
  readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
  readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
} {
  const tableRef = useRef<HTMLTableElement>(null);
  const last = useRef<FocusedRow | null>(null);

  function onFocus({ target }: FocusEvent<HTMLElement>): void {
    const id = target.closest<HTMLElement>(ROW)?.dataset['rowId'];
    last.current =
      id === undefined ? null : { id, index: Math.max(ids?.indexOf(id) ?? 0, 0), element: target };
  }

  function onBlur({ relatedTarget }: FocusEvent<HTMLElement>): void {
    // A janela aberta pela linha devolve o foco a ela: a linha continua sendo a origem.
    if (document.querySelector('dialog[open]')) return;
    if (!(relatedTarget instanceof Node && tableRef.current?.contains(relatedTarget))) {
      last.current = null;
    }
  }

  // Sem dependências: a linha pode sair antes ou depois de a janela que a removeu fechar.
  useLayoutEffect(() => {
    const row = last.current;
    const table = tableRef.current;
    const isLost = !document.activeElement || document.activeElement === document.body;
    if (!row || !ids || !table || !isLost || row.element.isConnected) return;
    last.current = null;
    const index = ids.includes(row.id) ? ids.indexOf(row.id) : Math.min(row.index, ids.length - 1);
    const next = table.querySelectorAll<HTMLElement>(ROW)[index];
    const target =
      next?.querySelector<HTMLElement>('[data-row-actions] :is(button, a)') ??
      next?.querySelector<HTMLElement>('[data-row-opener]') ??
      table;
    target.focus();
  });

  return { tableRef, onFocus, onBlur };
}
