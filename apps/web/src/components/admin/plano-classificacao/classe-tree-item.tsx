import { useId, type Ref } from 'react';
import { ChevronRight } from 'lucide-react';
import { rotuloClasse } from '@/lib/classes';
import { cn } from '@/lib/utils';
import type { NoArvore } from './arvore-classes';
import { ClasseSelos } from './classe-selos';

/** Daqui para baixo o recuo não cresce, para o nome caber no celular; o nível vai no `aria-level`. */
const RECUO_MAXIMO = 5;

interface Props {
  readonly ref: Ref<HTMLLIElement>;
  readonly no: NoArvore;
  readonly aberta: boolean;
  readonly selecionada: boolean;
  /** Está aqui só para situar um resultado da busca. */
  readonly soContexto: boolean;
  readonly tabIndex: number;
  readonly onFocus: () => void;
  readonly onSelecionar: () => void;
  readonly onAlternar: () => void;
}

export function ClasseTreeItem({
  ref, no, aberta, selecionada, soContexto, tabIndex, onFocus, onSelecionar, onAlternar,
}: Props) {
  const nomeId = useId();
  const { classe, nivel, temFilhas, posicao, irmas } = no;
  const rotulo = rotuloClasse(classe);

  return (
    <li
      ref={ref}
      role="treeitem"
      data-codigo={classe.codigo}
      tabIndex={tabIndex}
      aria-level={nivel + 1}
      aria-posinset={posicao}
      aria-setsize={irmas}
      aria-expanded={temFilhas ? aberta : undefined}
      aria-selected={selecionada}
      aria-labelledby={nomeId}
      onFocus={onFocus}
      onClick={onSelecionar}
      style={{ paddingLeft: `${Math.min(nivel, RECUO_MAXIMO) * 1.25}rem` }}
      className={cn(
        'flex min-h-11 cursor-pointer items-center rounded-control pr-3 text-sm transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        selecionada ? 'bg-primary-soft text-primary' : 'hover:bg-foreground/5',
        !selecionada && (soContexto || !classe.isActive ? 'text-muted-foreground' : 'text-foreground'),
      )}
    >
      {temFilhas ? (
        // Fora do Tab: no teclado são as setas. Fica com nome para o toque com leitor de tela.
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${aberta ? 'Recolher' : 'Expandir'} ${rotulo}`}
          onFocus={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            event.currentTarget.closest('li')?.focus(); // para as setas seguirem dali
            onAlternar();
          }}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ChevronRight className={cn('size-4 transition-transform', aberta && 'rotate-90')} aria-hidden="true" />
        </button>
      ) : (
        <span className="w-11 shrink-0" aria-hidden="true" />
      )}
      <span id={nomeId} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
        <span className="min-w-0 wrap-anywhere">{rotulo}</span>
        <ClasseSelos classe={classe} />
      </span>
    </li>
  );
}
