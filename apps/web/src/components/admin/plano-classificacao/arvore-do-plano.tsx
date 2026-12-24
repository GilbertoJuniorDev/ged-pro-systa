'use client';

import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { SearchInput } from '@/components/ui/search-input';
import { ClasseTree } from './classe-tree';
import { usePlanoVocabulario } from './plano-vocabulario';
import type { useArvoreClasses } from './use-arvore-classes';

const BOTAO =
  'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-pill px-3 text-sm font-medium text-primary transition-colors hover:bg-foreground/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface Props {
  readonly arvore: ReturnType<typeof useArvoreClasses>;
  readonly selecionadaId: string | null;
  readonly pedidoDeFoco: { readonly id: string } | null;
  readonly onSelecionar: (id: string) => void;
}

/** A árvore com a busca e os botões de expandir e recolher tudo. */
export function ArvoreDoPlano({ arvore, selecionadaId, pedidoDeFoco, onSelecionar }: Props) {
  const t = usePlanoVocabulario();
  const { achadas, visiveis } = arvore;

  return (
    <div className="min-w-0 rounded-card border border-border bg-surface p-3 sm:p-4">
      <SearchInput value={arvore.busca} onChange={arvore.buscar} placeholder="Buscar por código ou nome" />
      <div className="my-2 flex flex-wrap items-center gap-x-2">
        <button type="button" onClick={() => arvore.alternarTudo(true)} className={BOTAO}>
          <ChevronsUpDown className="size-4" aria-hidden="true" />
          Expandir tudo
        </button>
        <button type="button" onClick={() => arvore.alternarTudo(false)} className={BOTAO}>
          <ChevronsDownUp className="size-4" aria-hidden="true" />
          Recolher tudo
        </button>
        <p role="status" className="px-3 text-sm text-muted-foreground">
          {achadas && achadas.size > 0 && t.encontradas(achadas.size)}
          {achadas?.size === 0 && t.nadaEncontrado}
        </p>
      </div>
      {visiveis.length > 0 && (
        <ClasseTree
          rotulo={t.titulo}
          nos={visiveis}
          abertas={arvore.abertas}
          achadas={achadas}
          selecionadaId={selecionadaId}
          pedidoDeFoco={pedidoDeFoco}
          onSelecionar={onSelecionar}
          onAlternar={arvore.alternar}
        />
      )}
    </div>
  );
}
