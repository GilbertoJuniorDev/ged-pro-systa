import { Download, FolderOpen, Pencil, Trash2 } from 'lucide-react';
import type { MenuAction } from '@/components/ui/action-menu';

type Acao = (() => void) | false | undefined;

interface RowActions {
  /** Endereço do item. */
  readonly abrir?: string;
  readonly baixar?: Acao;
  readonly editar?: Acao;
  /** Ações próprias da lista, entre Editar e Excluir. */
  readonly outras?: readonly (MenuAction | false)[];
  readonly excluir?:
    | { readonly label: string; readonly onSelect: () => void; readonly disabledReason?: string }
    | false;
}

/**
 * Menu de linha das listas do Acervo: mesma ordem, nomes e ícones em Arquivos, Dossiês e
 * Documentos. Passe `false` no que o usuário não pode fazer neste item.
 */
export function rowActions({
  abrir,
  baixar,
  editar,
  outras = [],
  excluir,
}: RowActions): (MenuAction | false)[] {
  return [
    abrir !== undefined && { label: 'Abrir', icon: FolderOpen, href: abrir },
    !!baixar && { label: 'Baixar', icon: Download, onSelect: baixar },
    !!editar && { label: 'Editar', icon: Pencil, onSelect: editar },
    ...outras,
    !!excluir && { ...excluir, icon: Trash2, tone: 'danger' },
  ];
}
