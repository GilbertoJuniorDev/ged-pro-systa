'use client';

import type { AcaoNaListagem, ListagemDto } from '@ged/types';
import { useAgirNaListagem } from '@/hooks/use-eliminacao';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const TEXTOS = {
  APROVAR: {
    ato: 'aprovar',
    title: 'Aprovar a Listagem?',
    description: 'Confirma que os itens podem ser eliminados. Nada é apagado agora: a execução é outro ato.',
    confirmLabel: 'Aprovar',
    pendingLabel: 'Aprovando…',
  },
  PUBLICAR_EDITAL: {
    ato: 'edital',
    title: 'Publicar o Edital de ciência?',
    description:
      'O prazo para manifestação dos interessados começa hoje, e a execução só é liberada depois dele. O PDF do Edital fica disponível para divulgar.',
    confirmLabel: 'Publicar Edital',
    pendingLabel: 'Publicando…',
  },
  CANCELAR: {
    ato: 'cancelar',
    title: 'Cancelar a Listagem?',
    description: 'Os itens saem dela, continuam no Acervo e podem entrar em outra Listagem.',
    confirmLabel: 'Cancelar Listagem',
    pendingLabel: 'Cancelando…',
    cancelLabel: 'Voltar',
  },
} as const satisfies Partial<Record<AcaoNaListagem, object>>;

interface Props {
  readonly acao: keyof typeof TEXTOS;
  readonly listagem: ListagemDto;
  readonly onClose: () => void;
}

/** Pergunta antes dos atos que não pedem mais nada à pessoa. */
export function ConfirmarAtoDialog({ acao, listagem, onClose }: Props) {
  const agir = useAgirNaListagem(listagem.id);
  const { ato, ...textos } = TEXTOS[acao];
  return (
    <ConfirmDialog
      {...textos}
      isPending={agir.isPending}
      onConfirm={() => agir.mutate({ ato }, { onSuccess: onClose })}
      onCancel={onClose}
    />
  );
}
