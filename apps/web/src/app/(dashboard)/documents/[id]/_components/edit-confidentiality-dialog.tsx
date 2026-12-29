'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { DocumentDto } from '@/types';
import { useUpdateDocument } from '@/hooks/use-documents';
import { adicionaisParaEnviar } from '@/lib/departamentos-adicionais';
import { Dialog } from '@/components/ui/dialog';
import { ConfidentialitySection } from '@/components/documents/confidentiality-section';
import { confidentialitySchema } from '@/components/documents/confidentiality-schema';

const schema = z.object({
  confidentiality: confidentialitySchema,
});

type FormData = z.infer<typeof schema>;

interface EditConfidentialityDialogProps {
  document: DocumentDto;
  onClose: () => void;
}

export function EditConfidentialityDialog({ document, onClose }: EditConfidentialityDialogProps) {
  const updateDocument = useUpdateDocument();

  const {
    control,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      confidentiality: {
        nivelAcesso: document.nivelAcesso,
        departamentosAdicionais: [...document.departamentosAdicionais],
        accessUserIds: [...document.acessoUsuarioIds],
        exigeCadastro: document.exigeCadastro,
        destaque: document.destaque,
      },
    },
  });

  function onSubmit(data: FormData) {
    updateDocument.mutate(
      {
        id: document.id,
        payload: {
          nivelAcesso: data.confidentiality.nivelAcesso,
          departamentosAdicionais: adicionaisParaEnviar(data.confidentiality.departamentosAdicionais),
          accessUserIds: data.confidentiality.accessUserIds,
          exigeCadastro: data.confidentiality.exigeCadastro,
          destaque: data.confidentiality.destaque,
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Alterar nível de acesso"
      description={`"${document.nome}"`}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={updateDocument.isPending}
      isDirty={isDirty}
    >
      <Controller
        name="confidentiality"
        control={control}
        render={({ field }) => (
          <ConfidentialitySection
            value={field.value}
            onChange={field.onChange}
            canManage={document.acoes?.includes('GERENCIAR_NIVEL_ACESSO') === true}
            departamentoId={document.departamentoId}
            autor={
              document.protocoladoPorId && document.protocoladoPor
                ? { id: document.protocoladoPorId, nome: document.protocoladoPor }
                : undefined
            }
            errors={{
              nivelAcesso: errors.confidentiality?.nivelAcesso?.message,
              accessUserIds: errors.confidentiality?.accessUserIds?.message,
            }}
          />
        )}
      />
    </Dialog>
  );
}
