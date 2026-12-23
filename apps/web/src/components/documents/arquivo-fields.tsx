'use client';

import { Controller, type UseFormReturn } from 'react-hook-form';
import type { ResponsavelArquivoDto } from '@/types';
import { useResponsaveisArquivo } from '@/hooks/use-arquivos';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { FormSection } from '@/components/ui/form-section';
import { InfoNote } from '@/components/ui/info-note';
import type { ArquivoFormData, LocalSalvo } from './arquivo-form';
import { NivelAcessoField } from './nivel-acesso-field';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { SetoresField } from './setores-field';
import { SuporteLocalFields } from './suporte-local-fields';

const LABEL_CLASS = 'mb-1 block text-sm text-muted-foreground';

interface Props {
  readonly form: UseFormReturn<ArquivoFormData>;
  readonly departamentoId: string | undefined;
  /** Na edição: pode não estar entre as opções (outro departamento). */
  readonly responsavelAtual?: ResponsavelArquivoDto | null;
  /** Na edição: suporte e local já gravados. */
  readonly salvo?: LocalSalvo;
}

/** As seções do Arquivo, iguais em criar e editar. */
export function ArquivoFields({ form, departamentoId, responsavelAtual = null, salvo }: Props) {
  const { control, register, formState } = form;
  const { isGed } = useModoUso();
  const { data: responsaveis = [] } = useResponsaveisArquivo();
  const foraDaLista = responsavelAtual && !responsaveis.some((r) => r.id === responsavelAtual.id);

  return (
    <>
      <FormSection title="Identificação">
        <NomeDescricaoFields
          nome={register('nome')}
          descricao={register('descricao')}
          errors={{ nome: formState.errors.nome?.message, descricao: formState.errors.descricao?.message }}
          exemploNome="ex: Contratos Administrativos"
          exemploDescricao="Descreva o conteúdo deste arquivo…"
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                    ...[...responsaveis, ...(foraDaLista ? [responsavelAtual] : [])].map((r) => ({
                      value: r.id,
                      label: r.nome,
                    })),
                  ]}
                  placeholder="Selecionar responsável…"
                />
              )}
            />
          </div>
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
              placeholder="Restrito (padrão)"
            />
          )}
        />
        <Controller
          name="departamentoIds"
          control={control}
          render={({ field }) => (
            <SetoresField departamentoId={departamentoId} values={field.value} onChange={field.onChange} />
          )}
        />
      </FormSection>

      <FormSection title="Suporte e localização">
        <SuporteLocalFields form={form} salvo={salvo} />
      </FormSection>

      {isGed && (
        <InfoNote>
          <p>Os prazos de guarda vêm da Classe de cada Dossiê, e não do Arquivo.</p>
        </InfoNote>
      )}
    </>
  );
}
