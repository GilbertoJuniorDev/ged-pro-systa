'use client';

import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { DocumentDto, UpdateDocumentInput } from '@/types';
import { useUpdateDocument } from '@/hooks/use-documents';
import { useDepartments } from '@/hooks/use-departments';
import { useDossieOptions } from '@/hooks/use-dossies';
import { useAuth } from '@/hooks/use-auth';
import { isFullAccessRole } from '@/hooks/use-permissions';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
import { ClasseField } from './classe-field';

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
  const { user } = useAuth();
  const isAdmin = isFullAccessRole(user?.role);
  const { data: departamentos } = useDepartments(isAdmin);

  const isDepartamentoLocked = document.departamentoId !== null;
  const [departamentoId, setDepartamentoId] = useState(document.departamentoId ?? '');
  const effectiveDepartamentoId = isDepartamentoLocked
    ? (document.departamentoId ?? undefined)
    : departamentoId || undefined;

  const { data: dossies } = useDossieOptions(effectiveDepartamentoId);

  const {
    handleSubmit,
    control,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      classeId: document.classeId ?? '',
      dossieId: document.dossieId ?? '',
    },
  });

  // Classe e Dossiê são do departamento: trocar de um invalida os outros.
  function trocarDepartamento(id: string) {
    if (id === departamentoId) return;
    setDepartamentoId(id);
    setValue('classeId', '', { shouldDirty: true });
    setValue('dossieId', '', { shouldDirty: true });
  }

  const departamentoOptions = isAdmin
    ? (departamentos ?? []).map((d) => ({ value: d.id, label: d.nome }))
    : (user?.departamentos ?? [])
        .filter((d) => d.id === user?.selectedDepartmentId)
        .map((d) => ({ value: d.id, label: d.nome }));
  const departamentoNomeAtual = document.departamentoId
    ? (departamentos?.find((d) => d.id === document.departamentoId)?.nome ?? '—')
    : null;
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
    // Documento ainda sem departamento: o departamento escolhido vai junto na classificação.
    const departamentoNovo =
      !isDepartamentoLocked && effectiveDepartamentoId ? { departamentoId: effectiveDepartamentoId } : {};
    const payload: UpdateDocumentInput = {
      ...departamentoNovo,
      ...(classeChanged ? { classeId: data.classeId } : {}),
      ...(dossieChanged ? { dossieId: data.dossieId === '' ? null : data.dossieId } : {}),
    };
    updateDocument.mutate({ id: document.id, payload }, { onSuccess: onClose });
  }

  return (
    <Dialog
      title="Alterar classificação"
      description={`"${document.nome}"`}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={updateDocument.isPending}
      isDirty={isDirty || departamentoId !== (document.departamentoId ?? '')}
    >
      <div>
        <label className="mb-1 block text-sm text-muted-foreground">Departamento</label>
        {isDepartamentoLocked ? (
          <p className="rounded-lg border border-border bg-foreground/10 px-3.5 py-2.5 text-sm text-foreground">
            {departamentoNomeAtual}
          </p>
        ) : (
          <Combobox
            value={departamentoId}
            onValueChange={trocarDepartamento}
            options={departamentoOptions}
            placeholder="Selecione o departamento"
          />
        )}
      </div>

      <Controller
        name="classeId"
        control={control}
        render={({ field }) => (
          <ClasseField
            id="classificacao-classeId"
            departamentoId={effectiveDepartamentoId}
            value={emDossie ? '' : field.value}
            onChange={field.onChange}
            placeholder={effectiveDepartamentoId ? 'Selecione a Classe' : 'Selecione um departamento primeiro'}
            disabled={!effectiveDepartamentoId || emDossie}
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
              disabled={!effectiveDepartamentoId}
            />
          )}
        />
      </div>
    </Dialog>
  );
}
