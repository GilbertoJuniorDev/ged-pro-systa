'use client';

import { Controller, type UseFormReturn } from 'react-hook-form';
import { FormSection } from '@/components/ui/form-section';
import { ConfidentialitySection } from './confidentiality-section';
import type { UploadDocumentFormData } from './upload-document-schema';

interface Props {
  readonly form: UseFormReturn<UploadDocumentFormData>;
  readonly departamentoId: string | undefined;
  readonly podeMudarNivel: boolean;
}

export function AcessoDoProtocolo({ form, departamentoId, podeMudarNivel }: Props) {
  const { nivelAcesso, accessUserIds, fundamento, fundamentoTexto } = form.formState.errors.confidentiality ?? {};

  return (
    <FormSection title="Acesso">
      <Controller
        name="confidentiality"
        control={form.control}
        render={({ field }) => (
          <ConfidentialitySection
            value={field.value}
            onChange={field.onChange}
            canManage={podeMudarNivel}
            departamentoId={departamentoId ?? null}
            errors={{
              nivelAcesso: nivelAcesso?.message,
              accessUserIds: accessUserIds?.message,
              fundamento: fundamento?.message,
              fundamentoTexto: fundamentoTexto?.message,
            }}
          />
        )}
      />
    </FormSection>
  );
}
