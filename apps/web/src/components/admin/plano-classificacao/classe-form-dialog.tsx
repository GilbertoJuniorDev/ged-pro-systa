'use client';

import type { ClasseDto } from '@/types';
import { useCreateClasse } from '@/hooks/use-classes';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Dialog } from '@/components/ui/dialog';
import { ClasseCampos } from './classe-campos';
import { usePlanoVocabulario } from './plano-vocabulario';
import { paraEnvio, useClasseForm } from './use-classe-form';

interface Props {
  readonly classes: readonly ClasseDto[];
  readonly onClose: () => void;
  /** Depois de gravar e fechar. */
  readonly onCriada?: (classe: ClasseDto) => void;
}

/** Nova Classe. A edição fica no painel ao lado da árvore (`ClassePainel`). */
export function ClasseFormDialog({ classes, onClose, onCriada }: Props) {
  const create = useCreateClasse();
  const { isGed } = useModoUso();
  const t = usePlanoVocabulario();
  const form = useClasseForm();

  return (
    <Dialog
      title={t.nova}
      onClose={onClose}
      onSubmit={form.handleSubmit((data) => {
        const { classeMaeId, ...payload } = paraEnvio(data);
        create.mutate(
          { ...payload, ...(classeMaeId ? { classeMaeId } : {}) },
          {
            onSuccess: (criada) => {
              onClose();
              onCriada?.(criada);
            },
          },
        );
      })}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={create.isPending}
      isDirty={form.formState.isDirty}
    >
      <ClasseCampos form={form} classes={classes} />
      {isGed && (
        <p className="text-sm text-muted-foreground">
          Os prazos e a Destinação são definidos depois, na Tabela de Temporalidade.
        </p>
      )}
    </Dialog>
  );
}
