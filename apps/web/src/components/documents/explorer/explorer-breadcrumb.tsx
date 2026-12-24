'use client';

import { usePathname } from 'next/navigation';
import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/breadcrumb';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { tituloDoArquivo } from '@/lib/arquivos';
import type { ArquivoDto, DossieDto } from '@/types';
import { EXPLORER_VIEW_LABELS } from './explorer-tabs';

interface Props {
  readonly arquivo?: ArquivoDto;
  readonly dossie?: DossieDto;
}

/** Trilha do Acervo: a aba, e o Arquivo e o Dossiê abertos. Voltar à aba mantém os filtros. */
export function ExplorerBreadcrumb({ arquivo, dossie }: Props) {
  const pathname = usePathname();
  const { params, hrefFor } = useExplorerParams();

  const items: BreadcrumbItem[] = [
    { label: 'Acervo', href: pathname },
    {
      label: EXPLORER_VIEW_LABELS[params.view],
      href: hrefFor({ arquivo: undefined, dossie: undefined, page: undefined }),
    },
  ];
  if (arquivo) {
    items.push({
      label: tituloDoArquivo(arquivo),
      href: hrefFor({ arquivo: arquivo.id, dossie: undefined, page: undefined }),
    });
  }
  if (dossie) items.push({ label: dossie.nome });

  return <Breadcrumb items={items} />;
}
