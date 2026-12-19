'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { X } from 'lucide-react';
import type { DocumentDto, UpdateDocumentInput } from '@/types';
import { useUpdateDocument } from '@/hooks/use-documents';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { useDossieOptions } from '@/hooks/use-dossies';
import { Combobox } from '@/components/ui/combobox';
import { ClasseField } from './classe-field';
import { DepartamentoField } from './departamento-field';

const schema = z.object({
  classeId: z.string().optional().or(z.literal('')),
  dossieId: z.string().optional().or(z.literal('')),
});

type FormData = z.infer<typeof schema>;

interface Props {
  document: DocumentDto;
  onClose: () => void;
}

export function EditDocumentClassificationDialog({ document, onClose }: Props) {
  const updateDocument = useUpdateDocument();
  const { departmentId } = useActiveDepartment();
  const nomeDepartamento = useDepartmentName();

  // Documento ainda sem departamento: a classificação o leva para o Departamento ativo.
  const semDepartamento = document.departamentoId === null;
  const departamentoId = document.departamentoId ?? departmentId;

  const { data: dossies } = useDossieOptions(departamentoId);

  const {
    handleSubmit,
    control,
    watch,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      classeId: document.classeId ?? '',
      dossieId: document.dossieId ?? '',
    },
  });
  useUnsavedChanges(isDirty);

  // Documento em Dossiê não tem Classe própria: usa a do Dossiê.
  const emDossie = !!watch('dossieId');
  const dossieOptions = [
    { value: '', label: 'Nenhum (avulso)' },
    ...(dossies ?? []).map((d) => ({ value: d.id, label: d.nome })),
  ];

  function onSubmit(data: FormData) {
    const classeChanged = !data.dossieId && !!data.classeId && data.classeId !== (document.classeId ?? '');
    const dossieChanged = data.dossieId !== (document.dossieId ?? '');
    if (!classeChanged && !dossieChanged) {
      onClose();
      return;
    }
    const payload: UpdateDocumentInput = {
      ...(semDepartamento ? { departamentoId } : {}),
      ...(classeChanged ? { classeId: data.classeId } : {}),
      ...(dossieChanged ? { dossieId: data.dossieId === '' ? null : data.dossieId } : {}),
    };
    updateDocument.mutate({ id: document.id, payload }, { onSuccess: onClose });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface-elevated p-6 shadow-xl">
        <div className="mb-5 flex items-start justify-between">
          <div className="min-w-0">
            <p className="font-semibold text-foreground">Alterar classificação</p>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">&quot;{document.nome}&quot;</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {semDepartamento ? (
            <DepartamentoField />
          ) : (
            <div>
              <p className="mb-1 text-sm text-muted-foreground">Departamento</p>
              <p className="rounded-lg border border-border bg-foreground/10 px-3.5 py-2.5 text-sm text-foreground">
                {nomeDepartamento(document.departamentoId)}
              </p>
            </div>
          )}

          <Controller
            name="classeId"
            control={control}
            render={({ field }) => (
              <ClasseField
                id="classificacao-classeId"
                departamentoId={departamentoId}
                value={emDossie ? '' : field.value}
                onChange={field.onChange}
                disabled={emDossie}
                error={errors.classeId?.message}
                hint={emDossie ? 'O documento usa a Classe do Dossiê.' : undefined}
              />
            )}
          />

          <div>
            <label className="mb-1 block text-sm text-muted-foreground">Dossiê</label>
            <Controller
              name="dossieId"
              control={control}
              render={({ field }) => (
                <Combobox
                  value={field.value ?? ''}
                  onValueChange={field.onChange}
                  options={dossieOptions}
                  placeholder="Nenhum (avulso)"
                />
              )}
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={updateDocument.isPending}
              className="px-4 py-2 text-sm text-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={updateDocument.isPending}
              className="rounded-pill bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
            >
              {updateDocument.isPending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
