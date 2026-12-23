'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateDossie } from '@/hooks/use-dossies';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Dialog } from '@/components/ui/dialog';
import { DepartamentoField } from './departamento-field';
import { DossieFields } from './dossie-fields';
import { dossieSchema, novoDossieGedSchema, type DossieFormData } from './dossie-form';
import { somenteDigitos } from './interessado-fields';

interface Props {
  readonly onClose: () => void;
  /** Aberta de dentro de um Arquivo: ele já vem escolhido. */
  readonly arquivoId?: string;
}

export function CreateDossieDialog({ onClose, arquivoId = '' }: Props) {
  const create = useCreateDossie();
  const { departmentId } = useActiveDepartment();
  const { isGed } = useModoUso();
  const form = useForm<DossieFormData>({
    resolver: zodResolver(isGed ? novoDossieGedSchema : dossieSchema),
    defaultValues: {
      nome: '',
      descricao: '',
      arquivoId,
      classeId: '',
      nivelAcesso: undefined,
      interessado: { interessadoNome: '', interessadoDocumento: '' },
    },
  });

  function onSubmit(data: DossieFormData) {
    if (!departmentId) return;
    create.mutate(
      {
        nome: data.nome,
        descricao: data.descricao || null,
        departamentoId: departmentId,
        arquivoId: data.arquivoId || null,
        classeId: data.classeId || undefined,
        nivelAcesso: data.nivelAcesso,
        interessadoNome: data.interessado.interessadoNome.trim() || undefined,
        interessadoDocumento: somenteDigitos(data.interessado.interessadoDocumento) || undefined,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Novo Dossiê"
      onClose={onClose}
      onSubmit={form.handleSubmit(onSubmit)}
      submitLabel="Criar Dossiê"
      pendingLabel="Criando…"
      isPending={create.isPending}
      isDirty={form.formState.isDirty}
    >
      <DepartamentoField />
      <DossieFields form={form} departamentoId={departmentId} />
    </Dialog>
  );
}
