'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DOCUMENT_FASE } from '@ged/types';
import type { DocumentDto, UpdateDocumentInput } from '@/types';
import { useUpdateDocument } from '@/hooks/use-documents';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { useDossieOptions } from '@/hooks/use-dossies';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
import { InfoNote } from '@/components/ui/info-note';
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
  const { isGed } = useModoUso();
  const rotulo = isGed ? 'Classe' : 'Categoria';
  const podeClassificar = usePermissions().hasPermission('DOCUMENTS_CLASSIFY');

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
    <Dialog
      title="Alterar classificação"
      description={
        semDepartamento
          ? `"${document.nome}" está sem departamento. Ao salvar, ele vai para ${nomeDepartamento(departamentoId ?? null)}, o Departamento ativo.`
          : `"${document.nome}"`
      }
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={updateDocument.isPending}
      isDirty={isDirty}
    >
      {/* A API recusa trocar a Temporalidade depois da Corrente; o que a mantém ainda vale. */}
      {isGed && document.fase !== DOCUMENT_FASE.CORRENTE && (
        <InfoNote>
          <p>
            Este documento está fora da Fase Corrente. Só é aceita uma mudança que mantenha a
            Temporalidade dele, como levá-lo a um Dossiê com a mesma versão.
          </p>
        </InfoNote>
      )}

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
            label={rotulo}
            placeholder={`Selecione a ${rotulo}`}
            departamentoId={departamentoId}
            value={emDossie ? '' : field.value}
            onChange={field.onChange}
            disabled={emDossie || !podeClassificar}
            error={errors.classeId?.message}
            hint={
              emDossie
                ? `O documento usa a ${rotulo} do Dossiê.`
                : podeClassificar
                  ? undefined
                  : `Só quem pode classificar documentos muda a ${rotulo}.`
            }
          />
        )}
      />

      <div>
        <label htmlFor="classificacao-dossieId" className="mb-1 block text-sm text-muted-foreground">
          Dossiê
        </label>
        <Controller
          name="dossieId"
          control={control}
          render={({ field }) => (
            <Combobox
              id="classificacao-dossieId"
              value={field.value ?? ''}
              onValueChange={field.onChange}
              options={dossieOptions}
              placeholder="Nenhum (avulso)"
            />
          )}
        />
      </div>
    </Dialog>
  );
}
