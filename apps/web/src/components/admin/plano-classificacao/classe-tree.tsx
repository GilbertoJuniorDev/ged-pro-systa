'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeText } from '@/lib/utils';
import type { NoArvore } from './arvore-classes';
import { ClasseTreeItem } from './classe-tree-item';

/** Tempo entre letras para contarem como um só texto digitado. */
const PAUSA_AO_DIGITAR = 700;

interface Props {
  readonly rotulo: string;
  /** Só o que está visível, na ordem da tela. */
  readonly nos: readonly NoArvore[];
  readonly abertas: ReadonlySet<string>;
  readonly selecionadaId: string | null;
  /** Durante uma busca, as que casam; os níveis acima delas aparecem mais apagados. */
  readonly achadas?: ReadonlySet<string>;
  /** Um pedido novo leva o foco a esta Classe assim que ela estiver na lista. */
  readonly pedidoDeFoco: { readonly id: string } | null;
  readonly onSelecionar: (id: string) => void;
  readonly onAlternar: (ids: readonly string[], abrir: boolean) => void;
}

/**
 * Árvore com uma só parada do Tab (padrão "tree view" da ARIA): setas andam, expandem e
 * recolhem; Home e End vão às pontas; `*` expande as irmãs; letras e números procuram pelo
 * começo do código ou do nome; Enter e espaço selecionam.
 */
export function ClasseTree({
  rotulo, nos, abertas, selecionadaId, achadas, pedidoDeFoco, onSelecionar, onAlternar,
}: Props) {
  const itens = useRef(new Map<string, HTMLLIElement>());
  const digitado = useRef({ texto: '', quando: 0 });
  const atendido = useRef<Props['pedidoDeFoco']>(null);
  const [ativaId, setAtivaId] = useState<string | null>(null);
  // Recolher ou buscar pode esconder a ativa: a parada do Tab passa à selecionada ou à primeira.
  const ativa = [ativaId, selecionadaId].find((id) => nos.some((no) => no.classe.id === id)) ?? nos[0]?.classe.id;

  useEffect(() => {
    const alvo = pedidoDeFoco && itens.current.get(pedidoDeFoco.id);
    if (!alvo || atendido.current === pedidoDeFoco) return;
    atendido.current = pedidoDeFoco;
    alvo.focus();
  }, [pedidoDeFoco, nos]);

  const focar = (no: NoArvore | undefined) => no && itens.current.get(no.classe.id)?.focus();

  function procurar(letra: string, indice: number): void {
    const agora = Date.now();
    const { texto, quando } = digitado.current;
    const novo = agora - quando < PAUSA_AO_DIGITAR ? texto + letra : letra;
    digitado.current = { texto: novo, quando: agora };
    const comeca = ({ classe }: NoArvore) =>
      [classe.codigo, classe.nome].some((t) => normalizeText(t).startsWith(normalizeText(novo)));
    // Letra nova parte da seguinte; continuar o texto pode manter a atual.
    const inicio = indice + (novo === letra ? 1 : 0);
    focar([...nos.slice(inicio), ...nos.slice(0, inicio)].find(comeca));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    const indice = nos.findIndex((no) => itens.current.get(no.classe.id) === event.target);
    const no = nos[indice];
    if (!no || event.ctrlKey || event.metaKey || event.altKey) return;
    const { classe, maeId, temFilhas } = no;
    const aberta = temFilhas && abertas.has(classe.id);

    switch (event.key) {
      case 'ArrowDown': focar(nos[indice + 1]); break;
      case 'ArrowUp': focar(nos[indice - 1]); break;
      case 'Home': focar(nos[0]); break;
      case 'End': focar(nos.at(-1)); break;
      case 'ArrowRight':
        if (aberta) focar(nos[indice + 1]);
        else if (temFilhas) onAlternar([classe.id], true);
        break;
      case 'ArrowLeft':
        if (aberta) onAlternar([classe.id], false);
        else focar(nos.find((outro) => outro.classe.id === maeId));
        break;
      case '*':
        onAlternar(nos.filter((o) => o.maeId === maeId && o.temFilhas).map((o) => o.classe.id), true);
        break;
      case 'Enter':
      case ' ': onSelecionar(classe.id); break;
      default:
        if (event.key.length !== 1) return;
        procurar(event.key, indice);
    }
    event.preventDefault();
  }

  return (
    <ul role="tree" aria-label={rotulo} onKeyDown={handleKeyDown} className="space-y-0.5">
      {nos.map((no) => (
        <ClasseTreeItem
          key={no.classe.id}
          ref={(el) => {
            if (el) itens.current.set(no.classe.id, el);
            else itens.current.delete(no.classe.id);
          }}
          no={no}
          aberta={abertas.has(no.classe.id)}
          selecionada={no.classe.id === selecionadaId}
          soContexto={achadas !== undefined && !achadas.has(no.classe.id)}
          tabIndex={no.classe.id === ativa ? 0 : -1}
          onFocus={() => setAtivaId(no.classe.id)}
          onSelecionar={() => onSelecionar(no.classe.id)}
          onAlternar={() => onAlternar([no.classe.id], !abertas.has(no.classe.id))}
        />
      ))}
    </ul>
  );
}
