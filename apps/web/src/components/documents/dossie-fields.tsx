'use client';

import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { useModoUso } from '@/hooks/use-modo-uso';
import { FormSection } from '@/components/ui/form-section';
import { ArquivoDoDossieField } from './arquivo-do-dossie-field';
import { ClasseField } from './classe-field';
import type { DossieFormData } from './dossie-form';
import { InteressadoFields } from './interessado-fields';
import { NivelAcessoField } from './nivel-acesso-field';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { TemporalidadeDaClasse } from './temporalidade-da-classe';

interface Props {
  readonly form: UseFormReturn<DossieFormData>;
  readonly departamentoId: string | undefined;
  readonly isEdicao?: boolean;
}

/** As seções do Dossiê, iguais em criar e editar. */
export function DossieFields({ form, departamentoId, isEdicao = false }: Props) {
  const {
    control,
    register,
    formState: { errors, defaultValues },
  } = form;
  const { isGed } = useModoUso();
  const classeId = useWatch({ control, name: 'classeId' });
  // A API não retira a Classe de um Dossiê que já a tem.
  const podeFicarSemCategoria = !isGed && !defaultValues?.classeId;

  return (
    <>
      <FormSection title="Identificação">
        <NomeDescricaoFields
          nome={register('nome')}
          descricao={register('descricao')}
          errors={{ nome: errors.nome?.message, descricao: errors.descricao?.message }}
          exemploNome="ex: Processo Trabalhista 1234"
          exemploDescricao="Descreva o assunto deste dossiê…"
        />
        <Controller
          name="interessado"
          control={control}
          render={({ field }) => (
            <InteressadoFields
              value={field.value}
              onChange={field.onChange}
              errors={{
                interessadoNome: errors.interessado?.interessadoNome?.message,
                interessadoDocumento: errors.interessado?.interessadoDocumento?.message,
              }}
            />
          )}
        />
      </FormSection>

      <FormSection title={isGed ? 'Arquivo e Classe' : 'Arquivo e categoria'}>
        <Controller
          name="arquivoId"
          control={control}
          render={({ field }) => (
            <ArquivoDoDossieField departamentoId={departamentoId} value={field.value} onChange={field.onChange} />
          )}
        />
        <Controller
          name="classeId"
          control={control}
          render={({ field }) => (
            <ClasseField
              id="classeId"
              label={isGed ? 'Classe' : 'Categoria (opcional)'}
              placeholder={isGed ? 'Selecione a Classe' : 'Selecione a categoria'}
              emptyLabel={podeFicarSemCategoria ? 'Sem categoria' : undefined}
              departamentoId={departamentoId}
              value={field.value}
              onChange={field.onChange}
              error={errors.classeId?.message}
            />
          )}
        />
        {isGed && <TemporalidadeDaClasse classeId={classeId} isEdicao={isEdicao} />}
      </FormSection>

      <FormSection title="Acesso">
        <Controller
          name="nivelAcesso"
          control={control}
          render={({ field }) => (
            <NivelAcessoField
              id="nivelAcesso"
              value={field.value}
              onChange={field.onChange}
              placeholder="Restrito, ou o do arquivo se for mais restrito"
            />
          )}
        />
      </FormSection>
    </>
  );
}
