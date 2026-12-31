'use client';

import { useState, type ReactNode } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { ARQUIVO_STATUS, type ArquivoDto } from '@/types';
import { useDeleteArquivo, useEncerrarArquivo, useReabrirArquivo } from '@/hooks/use-arquivos';
import { tituloDoArquivo } from '@/lib/arquivos';
import type { MenuAction } from '@/components/ui/action-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EditArquivoDialog } from '../edit-arquivo-dialog';
import { ReabrirDialog } from '../reabrir-dialog';
import { rowActions } from '../row-actions';

type Janela = 'editar' | 'encerrar' | 'reabrir' | 'remover';

function motivoParaNaoRemover({ temDossies, dossiesCount }: ArquivoDto): string | undefined {
  if (!temDossies) return undefined;
  return dossiesCount > 0
    ? 'Este Arquivo tem Dossiês. Mova ou remova os Dossiês antes.'
    : 'Este Arquivo tem Dossiês de outro departamento. Mova ou remova os Dossiês antes.';
}

/**
 * Atos sobre um Arquivo, iguais nas listas e dentro dele: o menu (`acoes`) e a janela aberta por
 * ele (`janela`), que a tela monta fora do cartão ou da tabela.
 */
export function useArquivoAcoes({ onRemovido }: { readonly onRemovido?: () => void } = {}): {
  readonly acoes: (arquivo: ArquivoDto, abrir?: string) => (MenuAction | false)[];
  readonly janela: ReactNode;
} {
  const [aberta, setAberta] = useState<{ readonly tipo: Janela; readonly arquivo: ArquivoDto } | null>(null);

  function acoes(arquivo: ArquivoDto, abrir?: string): (MenuAction | false)[] {
    const em = (tipo: Janela) => () => setAberta({ tipo, arquivo });
    const podeGerir = arquivo.acoes.includes('GERENCIAR_ARQUIVOS');
    const isAberto = arquivo.status === ARQUIVO_STATUS.ABERTO;
    return rowActions({
      abrir,
      // A API recusa alterar um Arquivo encerrado. Quem não o gerencia abre a edição só com o Nível de acesso.
      editar: (podeGerir || arquivo.acoes.includes('GERENCIAR_NIVEL_ACESSO')) && isAberto && em('editar'),
      outras: [
        podeGerir &&
          (isAberto
            ? { label: 'Encerrar', icon: Lock, onSelect: em('encerrar') }
            : { label: 'Reabrir', icon: LockOpen, onSelect: em('reabrir') }),
      ],
      excluir: arquivo.acoes.includes('REMOVER') && {
        label: 'Remover',
        onSelect: em('remover'),
        disabledReason: motivoParaNaoRemover(arquivo),
      },
    });
  }

  return {
    acoes,
    janela: aberta && <ArquivoJanela {...aberta} onClose={() => setAberta(null)} onRemovido={onRemovido} />,
  };
}

interface ArquivoJanelaProps {
  readonly tipo: Janela;
  readonly arquivo: ArquivoDto;
  readonly onClose: () => void;
  readonly onRemovido?: () => void;
}

function ArquivoJanela({ tipo, arquivo, onClose, onRemovido }: ArquivoJanelaProps) {
  const encerrar = useEncerrarArquivo();
  const reabrir = useReabrirArquivo();
  const remover = useDeleteArquivo();
  const nome = `"${tituloDoArquivo(arquivo)}"`;

  switch (tipo) {
    case 'editar':
      return <EditArquivoDialog arquivo={arquivo} onClose={onClose} />;
    case 'encerrar':
      return (
        <ConfirmDialog
          title="Encerrar arquivo?"
          description={`O arquivo ${nome} será encerrado. Não será mais possível editá-lo ou vincular novos dossiês até reabri-lo.`}
          confirmLabel="Encerrar"
          pendingLabel="Encerrando…"
          isPending={encerrar.isPending}
          onConfirm={() => encerrar.mutate(arquivo.id, { onSuccess: onClose })}
          onCancel={onClose}
        />
      );
    case 'reabrir':
      return (
        <ReabrirDialog
          title="Reabrir arquivo?"
          description={`O arquivo ${nome} voltará a aceitar edições e novos dossiês.`}
          isPending={reabrir.isPending}
          onConfirm={(motivo) => reabrir.mutate({ id: arquivo.id, motivo }, { onSuccess: onClose })}
          onCancel={onClose}
        />
      );
    case 'remover':
      return (
        <ConfirmDialog
          title="Remover arquivo?"
          description={`O arquivo ${nome} será removido permanentemente.`}
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={remover.isPending}
          onConfirm={() =>
            remover.mutate(arquivo.id, {
              onSuccess: () => {
                onClose();
                onRemovido?.();
              },
            })
          }
          onCancel={onClose}
        />
      );
  }
}
