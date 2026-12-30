'use client';

import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { useClasses } from '@/hooks/use-classes';
import { useModoUso } from '@/hooks/use-modo-uso';
import { rotuloClassePorId } from '@/lib/classes';
import { FormSection } from '@/components/ui/form-section';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { ArquivoDoDossieField } from './arquivo-do-dossie-field';
import { ClasseField } from './classe-field';
import type { DossieFormData } from './dossie-form';
import { InteressadoFields } from './interessado-fields';
import { NivelAcessoField } from './nivel-acesso-field';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { TemporalidadeDaClasse } from './temporalidade-da-classe';

/** O que a pessoa pode mudar; o resto ela só lê. */
export interface PodeNoDossie {
  readonly dados: boolean;
  readonly classe: boolean;
  readonly nivelAcesso: boolean;
}

interface Props {
  readonly form: UseFormReturn<DossieFormData>;
  readonly departamentoId: string | undefined;
  readonly pode: PodeNoDossie;
  readonly isEdicao?: boolean;
  /** Dossiê encerrado: a Classe e o Arquivo ficam só para leitura, com o nome do Arquivo. */
  readonly encerrado?: { readonly arquivo: string };
}

const MOTIVO_ENCERRADO = 'Dossiê encerrado: reabra o Dossiê para mudar.';

/** As seções do Dossiê, iguais em criar e editar. */
export function DossieFields({ form, departamentoId, pode, isEdicao = false, encerrado }: Props) {
  const {
    control,
    register,
    formState: { errors, defaultValues },
  } = form;
  const { isGed } = useModoUso();
  const { data: classes } = useClasses();
  const classeId = useWatch({ control, name: 'classeId' });
  // A API não retira a Classe de um Dossiê que já a tem.
  const podeFicarSemCategoria = !isGed && !defaultValues?.classeId;
  const nomeDaClasse = isGed ? 'Classe' : 'Categoria';
  const tituloDaClasse = pode.dados ? `Arquivo e ${isGed ? 'Classe' : 'categoria'}` : nomeDaClasse;

  return (
    <>
      <FormSection title="Identificação">
        {pode.dados ? (
          <>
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
          </>
        ) : (
          <ReadOnlyField label="Nome" value={defaultValues?.nome ?? '—'} />
        )}
      </FormSection>

      <FormSection title={tituloDaClasse}>
        {pode.dados && encerrado && <ReadOnlyField label="Arquivo" value={encerrado.arquivo} hint={MOTIVO_ENCERRADO} />}
        {pode.dados && !encerrado && (
          <Controller
            name="arquivoId"
            control={control}
            render={({ field }) => (
              <ArquivoDoDossieField departamentoId={departamentoId} value={field.value} onChange={field.onChange} />
            )}
          />
        )}
        {pode.classe ? (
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
        ) : (
          <ReadOnlyField
            label={nomeDaClasse}
            value={classeId || isGed ? rotuloClassePorId(classes, classeId) : 'Sem categoria'}
            hint={encerrado ? MOTIVO_ENCERRADO : 'Só quem pode classificar no departamento do dossiê pode mudá-la.'}
          />
        )}
        {isGed && <TemporalidadeDaClasse classeId={classeId} isEdicao={isEdicao} />}
      </FormSection>

      <FormSection title="Acesso">
        <Controller
          name="nivelAcesso"
          control={control}
          render={({ field }) => (
            <NivelAcessoField
              id="nivelAcesso"
              podeMudar={pode.nivelAcesso}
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
