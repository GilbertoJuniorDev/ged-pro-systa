'use client';

import type { UseFormReturn } from 'react-hook-form';
import { FormSection } from '@/components/ui/form-section';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { DepartamentoField } from './departamento-field';
import { OndeGuardarFields } from './onde-guardar-fields';
import type { UploadDocumentFormData } from './upload-document-schema';

interface Props {
  readonly form: UseFormReturn<UploadDocumentFormData>;
  readonly destino: { readonly id: string; readonly nome: string } | null;
  /** O Departamento ativo já não é o destino. */
  readonly trocado: boolean;
  readonly podeMudarNivel: boolean;
}

export function OndeGuardarDoProtocolo({ form, destino, trocado, podeMudarNivel }: Props) {
  return (
    <FormSection title="Onde guardar">
      {trocado && destino ? (
        <ReadOnlyField
          label="Departamento"
          value={destino.nome}
          hint="É o departamento em que você começou este protocolo."
        />
      ) : (
        <DepartamentoField />
      )}
      <OndeGuardarFields form={form} departamentoId={destino?.id} podeMudarNivel={podeMudarNivel} />
    </FormSection>
  );
}
