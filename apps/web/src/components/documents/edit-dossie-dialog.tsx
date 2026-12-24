'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DossieDto } from '@/types';
import { useUpdateDossie } from '@/hooks/use-dossies';
import { useDepartmentName } from '@/hooks/use-active-department';
import { Dialog } from '@/components/ui/dialog';
import { DepartamentoField } from './departamento-field';
import { DossieFields } from './dossie-fields';
import { dossieSchema, type DossieFormData } from './dossie-form';
import { interessadoDoDto, somenteDigitos } from './interessado-fields';

interface Props {
  readonly dossie: DossieDto;
  readonly onClose: () => void;
}

export function EditDossieDialog({ dossie, onClose }: Props) {
  const update = useUpdateDossie();
  const nomeDepartamento = useDepartmentName();
  const form = useForm<DossieFormData>({
    resolver: zodResolver(dossieSchema),
    defaultValues: {
      nome: dossie.nome,
      descricao: dossie.descricao ?? '',
      arquivoId: dossie.arquivoId ?? '',
      classeId: dossie.classeId ?? '',
      nivelAcesso: dossie.nivelAcesso,
      interessado: interessadoDoDto(dossie),
    },
  });

  function onSubmit(data: DossieFormData) {
    update.mutate(
      {
        id: dossie.id,
        // Sem departamento: editar nunca muda o do Dossiê.
        payload: {
          nome: data.nome,
          descricao: data.descricao || null,
          arquivoId: data.arquivoId || null,
          // Só reenvia a Classe quando muda: reclassificar refixa a Temporalidade.
          classeId: data.classeId && data.classeId !== dossie.classeId ? data.classeId : undefined,
          nivelAcesso: data.nivelAcesso,
          // Vazio limpa o Interessado.
          interessadoNome: data.interessado.interessadoNome.trim() || null,
          interessadoDocumento: somenteDigitos(data.interessado.interessadoDocumento) || null,
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Editar Dossiê"
      onClose={onClose}
      onSubmit={form.handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={update.isPending}
      isDirty={form.formState.isDirty}
    >
      <DepartamentoField nome={nomeDepartamento(dossie.departamentoId) ?? '—'} />
      <DossieFields form={form} departamentoId={dossie.departamentoId} isEdicao />
    </Dialog>
  );
}
