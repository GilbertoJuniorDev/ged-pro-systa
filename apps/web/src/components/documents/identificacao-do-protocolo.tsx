'use client';

import { Controller, type UseFormReturn } from 'react-hook-form';
import { FormSection } from '@/components/ui/form-section';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { ProtocoloFields } from './protocolo-fields';
import type { UploadDocumentFormData } from './upload-document-schema';
import { ValidadeField } from './validade-field';

interface Props {
  readonly form: UseFormReturn<UploadDocumentFormData>;
  /** Mais de um documento: o nome fica em cada um. */
  readonly varios: boolean;
}

export function IdentificacaoDoProtocolo({ form, varios }: Props) {
  const {
    register,
    control,
    formState: { errors },
  } = form;

  return (
    <FormSection title={varios ? 'Identificação, igual para todos' : 'Identificação'}>
      <NomeDescricaoFields
        nome={varios ? undefined : register('nome')}
        descricao={register('descricao')}
        errors={{ nome: errors.nome?.message, descricao: errors.descricao?.message }}
        exemploNome="Vem do documento escolhido"
        exemploDescricao="Descreva o conteúdo do documento…"
      />
      <Controller
        name="protocolo"
        control={control}
        render={({ field }) => (
          <ProtocoloFields
            value={field.value}
            onChange={field.onChange}
            errors={{
              dataDocumento: errors.protocolo?.dataDocumento?.message,
              tipoDocumentalId: errors.protocolo?.tipoDocumentalId?.message,
              origem: errors.protocolo?.origem?.message,
              interessadoNome: errors.protocolo?.interessadoNome?.message,
              interessadoDocumento: errors.protocolo?.interessadoDocumento?.message,
            }}
          />
        )}
      />
      <Controller
        name="validade"
        control={control}
        render={({ field }) => <ValidadeField value={field.value} onChange={field.onChange} />}
      />
    </FormSection>
  );
}
