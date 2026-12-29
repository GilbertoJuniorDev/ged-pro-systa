'use client';

import type { ComponentProps } from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import type { ResponsavelArquivoDto } from '@/types';
import { useDepartamentosParaCompartilhar, useResponsaveisArquivo } from '@/hooks/use-arquivos';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { FormSection } from '@/components/ui/form-section';
import { LABEL_CLASS } from '@/components/ui/form-styles';
import { InfoNote } from '@/components/ui/info-note';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import type { ArquivoFormData, LocalSalvo } from './arquivo-form';
import { DepartamentosAdicionaisField, DepartamentosAdicionaisSomenteLeitura } from './departamentos-adicionais-field';
import { NivelAcessoField } from './nivel-acesso-field';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { SuporteLocalFields } from './suporte-local-fields';

/** O que a pessoa pode mudar; o resto ela só lê. */
export interface PodeNoArquivo {
  readonly dados: boolean;
  readonly departamentos: boolean;
  readonly nivelAcesso: boolean;
}

interface Props {
  readonly form: UseFormReturn<ArquivoFormData>;
  readonly departamentoId: string | undefined;
  readonly pode: PodeNoArquivo;
  /** Na edição: pode não estar entre as opções (outro departamento). */
  readonly responsavelAtual?: ResponsavelArquivoDto | null;
  /** Na edição: suporte e local já gravados. */
  readonly salvo?: LocalSalvo;
}

/** As seções do Arquivo, iguais em criar e editar. */
export function ArquivoFields({ form, departamentoId, pode, responsavelAtual = null, salvo }: Props) {
  const { control, register, formState } = form;
  const { isGed } = useModoUso();

  return (
    <>
      <FormSection title="Identificação">
        {pode.dados ? (
          <>
            <NomeDescricaoFields
              nome={register('nome')}
              descricao={register('descricao')}
              errors={{ nome: formState.errors.nome?.message, descricao: formState.errors.descricao?.message }}
              exemploNome="ex: Contratos Administrativos"
              exemploDescricao="Descreva o conteúdo deste arquivo…"
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ResponsavelField form={form} atual={responsavelAtual} />
              <div className="min-w-0">
                <label className={LABEL_CLASS} htmlFor="arquivo-data-abertura">
                  Data de abertura
                </label>
                <Controller
                  name="dataAbertura"
                  control={control}
                  render={({ field }) => (
                    <DatePicker id="arquivo-data-abertura" value={field.value} onChange={field.onChange} />
                  )}
                />
              </div>
            </div>
          </>
        ) : (
          <ReadOnlyField label="Nome" value={formState.defaultValues?.nome ?? '—'} />
        )}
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
              placeholder="Restrito (padrão)"
            />
          )}
        />
        <Controller
          name="departamentosAdicionais"
          control={control}
          render={({ field }) =>
            pode.departamentos ? (
              <AdicionaisField departamentoId={departamentoId} values={field.value} onChange={field.onChange} />
            ) : (
              <DepartamentosAdicionaisSomenteLeitura values={field.value} />
            )
          }
        />
      </FormSection>

      {pode.dados && (
        <FormSection title="Suporte e localização">
          <SuporteLocalFields form={form} salvo={salvo} />
        </FormSection>
      )}

      {pode.dados && isGed && (
        <InfoNote>
          <p>Os prazos de guarda vêm da Classe de cada Dossiê, e não do Arquivo.</p>
        </InfoNote>
      )}
    </>
  );
}

type AdicionaisFieldProps = Omit<ComponentProps<typeof DepartamentosAdicionaisField>, 'departamentos' | 'explicacao'>;

/** À parte porque só busca as opções para quem pode mudar os departamentos. */
function AdicionaisField(props: AdicionaisFieldProps) {
  const { data: departamentos } = useDepartamentosParaCompartilhar();

  return (
    <DepartamentosAdicionaisField
      {...props}
      departamentos={departamentos}
      explicacao="Leitura: só ver. Edição: também editar, encerrar e reabrir, para quem gerencia os arquivos desse departamento."
    />
  );
}

interface ResponsavelFieldProps {
  readonly form: UseFormReturn<ArquivoFormData>;
  readonly atual: ResponsavelArquivoDto | null;
}

/** À parte porque só busca as opções para quem pode editar os dados. */
function ResponsavelField({ form: { control }, atual }: ResponsavelFieldProps) {
  const { data: responsaveis = [] } = useResponsaveisArquivo();
  const foraDaLista = atual && !responsaveis.some((r) => r.id === atual.id);

  return (
    <div className="min-w-0">
      <label className={LABEL_CLASS} htmlFor="arquivo-responsavel">
        Responsável
      </label>
      <Controller
        name="responsavelId"
        control={control}
        render={({ field }) => (
          <Combobox
            id="arquivo-responsavel"
            value={field.value}
            onValueChange={field.onChange}
            options={[
              { value: '', label: 'Sem responsável' },
              ...[...responsaveis, ...(foraDaLista ? [atual] : [])].map((r) => ({
                value: r.id,
                label: r.nome,
              })),
            ]}
            placeholder="Selecionar responsável…"
          />
        )}
      />
    </div>
  );
}
