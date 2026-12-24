'use client';

import { useEffect, useRef } from 'react';
import type { ClasseDto } from '@/types';
import { useUpdateClasse } from '@/hooks/use-classes';
import { useModoUso } from '@/hooks/use-modo-uso';
import { rotuloClasse } from '@/lib/classes';
import { cn } from '@/lib/utils';
import { Dialog } from '@/components/ui/dialog';
import { LeavePageGuard } from '@/components/ui/leave-page-guard';
import * as s from '@/components/ui/form-styles';
import { ClasseCampos } from './classe-campos';
import { PainelDaClasse } from './classe-painel';
import { ClassePrazosAviso } from './classe-prazos-aviso';
import { ClasseSelos } from './classe-selos';
import { paraEnvio, useClasseForm, valoresDaClasse, type ClasseFormData } from './use-classe-form';

export type EstadoDaEdicao = 'limpo' | 'alterado' | 'salvando';

interface Props {
  readonly classe: ClasseDto;
  readonly classes: readonly ClasseDto[];
  /** Painel ao lado; senão, janela em tela cheia. Mudar de forma não perde o que foi digitado. */
  readonly aoLado: boolean;
  readonly onEstado: (estado: EstadoDaEdicao) => void;
  readonly onSalva: (dados: ClasseFormData) => void;
  readonly onRemover: () => void;
  readonly onClose: () => void;
  /** Seguir um link com alterações por salvar, na janela: quem chama pergunta antes. */
  readonly onSairPara: (href: string) => void;
}

/** Edição da Classe selecionada. Monte com `key={classe.id}`. */
export function ClasseEdicao({
  classe, classes, aoLado, onEstado, onSalva, onRemover, onClose, onSairPara,
}: Props) {
  const update = useUpdateClasse();
  const { isGed } = useModoUso();
  const form = useClasseForm(classe);
  const salvarRef = useRef<HTMLButtonElement>(null);
  const { isDirty } = form.formState;
  const { isPending } = update;
  const { reset } = form;

  useEffect(() => {
    onEstado(isPending ? 'salvando' : isDirty ? 'alterado' : 'limpo');
    return () => onEstado('limpo');
  }, [onEstado, isPending, isDirty]);

  // A Classe foi relida: atualiza os campos, nunca por cima do que a pessoa está digitando.
  useEffect(() => {
    if (!isDirty && !isPending) reset(valoresDaClasse(classe));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando a Classe muda
  }, [classe, reset]);

  // Os campos ficam desabilitados no envio: o foco que estava num deles não pode se perder.
  useEffect(() => {
    if (isPending && document.activeElement === document.body) salvarRef.current?.focus();
  }, [isPending]);

  const enviar = form.handleSubmit((dados) => {
    if (isPending || !isDirty) return;
    update.mutate(
      { id: classe.id, payload: paraEnvio(dados) },
      {
        onSuccess: () => {
          reset(dados);
          onSalva(dados);
        },
      },
    );
  });

  const campos = (
    <>
      <fieldset disabled={isPending} className="min-w-0 space-y-4">
        <ClasseCampos form={form} classes={classes} classe={classe} />
      </fieldset>
      {isGed && (
        <ClassePrazosAviso
          classe={classe}
          onClick={(event, href) => {
            if (aoLado || !isDirty) return; // ao lado, quem pergunta é o LeavePageGuard
            event.preventDefault();
            onSairPara(href);
          }}
        />
      )}
    </>
  );
  const remover = (
    <button
      type="button"
      onClick={onRemover}
      disabled={isPending}
      className="min-h-11 cursor-pointer rounded-pill px-4 text-sm font-medium text-danger transition-colors hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
    >
      Remover
    </button>
  );

  if (!aoLado) {
    return (
      <Dialog
        title={rotuloClasse(classe)}
        onClose={onClose}
        onSubmit={enviar}
        submitLabel="Salvar"
        pendingLabel="Salvando…"
        submitDisabled={!isDirty}
        isPending={isPending}
        isDirty={isDirty}
      >
        <ClasseSelos classe={classe} />
        {campos}
        {remover}
      </Dialog>
    );
  }

  const inerte = isPending || !isDirty;
  return (
    <PainelDaClasse classe={classe}>
      <LeavePageGuard active={isDirty} />
      <form onSubmit={enviar} noValidate>
        <div className="space-y-4 px-6 py-4">{campos}</div>
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3 md:sticky md:bottom-0 md:bg-surface">
          {remover}
          <span className="grow" />
          {isDirty && !isPending && (
            <button
              type="button"
              onClick={() => {
                reset();
                salvarRef.current?.focus(); // este botão some
              }}
              className={cn(s.BUTTON_SECONDARY_CLASS, 'min-h-11')}
            >
              Desfazer
            </button>
          )}
          {/* `aria-disabled` em vez de `disabled`: o foco continua nele depois de salvar. */}
          <button
            ref={salvarRef}
            type="submit"
            aria-disabled={inerte}
            className={cn(
              s.BUTTON_PRIMARY_CLASS,
              'min-h-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
              inerte && 'cursor-not-allowed opacity-50',
            )}
          >
            {isPending ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </PainelDaClasse>
  );
}
