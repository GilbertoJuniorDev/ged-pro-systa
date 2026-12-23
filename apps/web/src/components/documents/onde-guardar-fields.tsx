'use client';

import { useState } from 'react';
import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { DOSSIE_STATUS, NIVEL_ACESSO, type DossieDto, type NivelAcesso } from '@/types';
import { useClasses } from '@/hooks/use-classes';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useDossie, useDossies } from '@/hooks/use-dossies';
import { useModoUso } from '@/hooks/use-modo-uso';
import { rotuloClassePorId } from '@/lib/classes';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { InfoNote } from '@/components/ui/info-note';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { ArquivoDoDossieField } from './arquivo-do-dossie-field';
import { ClasseField } from './classe-field';
import type { UploadDocumentFormData } from './upload-document-schema';

const SEM_ARQUIVO = 'sem-arquivo';

const RESTRICAO: Record<NivelAcesso, number> = {
  [NIVEL_ACESSO.PUBLICO]: 0,
  [NIVEL_ACESSO.RESTRITO]: 1,
  [NIVEL_ACESSO.SIGILOSO]: 2,
};

interface Props {
  readonly form: UseFormReturn<UploadDocumentFormData>;
  readonly departamentoId: string | undefined;
  readonly podeMudarNivel: boolean;
}

/** O Dossiê do documento, achado pelo Arquivo dele, ou documento avulso com a própria Classe. */
export function OndeGuardarFields({ form, departamentoId, podeMudarNivel }: Props) {
  const {
    control,
    setValue,
    clearErrors,
    formState: { errors },
  } = form;
  const { isGed } = useModoUso();
  const [busca, setBusca] = useState('');
  const [avulso, arquivoId, dossieId] = useWatch({ control, name: ['avulso', 'arquivoId', 'dossieId'] });
  const { data: dossies } = useDossies(
    {
      departamentoId,
      ...(arquivoId === SEM_ARQUIVO ? { semArquivo: true } : { arquivoId }),
      // Dossiê encerrado não recebe documentos.
      status: DOSSIE_STATUS.ABERTO,
      search: useDebouncedValue(busca, 300) || undefined,
      limit: 100,
    },
    { enabled: !avulso && arquivoId !== '' },
  );
  const { data: escolhido } = useDossie(avulso ? undefined : dossieId || undefined);
  const options = (dossies?.data ?? []).map((d) => ({ value: d.id, label: d.nome }));
  // A busca pode ter deixado o escolhido fora da lista.
  if (escolhido && !options.some((o) => o.value === escolhido.id)) {
    options.unshift({ value: escolhido.id, label: escolhido.nome });
  }

  return (
    <>
      <Controller
        name="avulso"
        control={control}
        render={({ field }) => (
          <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm text-foreground">
            <Checkbox
              checked={field.value}
              onChange={(e) => {
                field.onChange(e.target.checked);
                clearErrors(['dossieId', 'classeId']);
              }}
            />
            Documento avulso, sem Dossiê
          </label>
        )}
      />

      {avulso ? (
        <Controller
          name="classeId"
          control={control}
          render={({ field }) => (
            <ClasseField
              id="classeId"
              label={isGed ? 'Classe' : 'Categoria (opcional)'}
              placeholder={isGed ? 'Selecione a Classe' : 'Selecione a categoria'}
              emptyLabel={isGed ? undefined : 'Sem categoria'}
              departamentoId={departamentoId}
              value={field.value}
              onChange={field.onChange}
              error={errors.classeId?.message}
              hint={isGed ? 'Obrigatória para documento avulso.' : undefined}
            />
          )}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Controller
              name="arquivoId"
              control={control}
              render={({ field }) => (
                <ArquivoDoDossieField
                  departamentoId={departamentoId}
                  value={field.value}
                  onChange={(id) => {
                    if (id === field.value) return;
                    field.onChange(id);
                    setValue('dossieId', '', { shouldDirty: true });
                  }}
                  semArquivo={{ value: SEM_ARQUIVO, label: 'Dossiês sem Arquivo' }}
                  placeholder="Selecione o Arquivo"
                  hint="Escolha o Arquivo para ver os Dossiês dele."
                />
              )}
            />
            <Controller
              name="dossieId"
              control={control}
              render={({ field }) => (
                <div>
                  <label className="mb-1 block text-sm text-muted-foreground" htmlFor="dossieId">
                    Dossiê
                  </label>
                  <Combobox
                    id="dossieId"
                    value={field.value}
                    onValueChange={(id) => {
                      field.onChange(id);
                      clearErrors('dossieId');
                    }}
                    options={options}
                    placeholder={arquivoId === '' ? 'Escolha antes o Arquivo' : 'Selecione o Dossiê'}
                    disabled={arquivoId === ''}
                    error={!!errors.dossieId}
                    onSearch={setBusca}
                  />
                  {errors.dossieId ? (
                    <p className="mt-1 text-xs text-danger">{errors.dossieId.message}</p>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">Só os abertos recebem documentos.</p>
                  )}
                </div>
              )}
            />
          </div>
          {escolhido && <DoDossie dossie={escolhido} form={form} podeMudarNivel={podeMudarNivel} />}
        </>
      )}
    </>
  );
}

/** O que o documento recebe do Dossiê: a Classe e o limite do Nível de acesso. */
function DoDossie({
  dossie,
  form: { control },
  podeMudarNivel,
}: Pick<Props, 'form' | 'podeMudarNivel'> & { readonly dossie: DossieDto }) {
  const { isGed } = useModoUso();
  const { data: classes } = useClasses();
  const nivel = useWatch({ control, name: 'confidentiality.nivelAcesso' });

  return (
    <>
      {dossie.classeId !== null && (
        <ReadOnlyField
          label={isGed ? 'Classe' : 'Categoria'}
          value={rotuloClassePorId(classes, dossie.classeId)}
          hint="Herdada do Dossiê."
        />
      )}
      {isGed && dossie.classeId === null && (
        <InfoNote>
          <p>
            Este Dossiê ainda não tem Classe. O documento pode ser protocolado, e os prazos de guarda só contam
            depois que o Dossiê for classificado.
          </p>
        </InfoNote>
      )}
      {RESTRICAO[nivel] < RESTRICAO[dossie.nivelAcesso] && (
        <InfoNote>
          <p>
            Este Dossiê é {dossie.nivelAcesso === NIVEL_ACESSO.SIGILOSO ? 'Sigiloso' : 'Restrito'}, e o documento
            precisa ser ao menos tão restrito quanto ele.{' '}
            {podeMudarNivel
              ? 'Mude o Nível de acesso, na seção Acesso.'
              : 'Você não pode mudar o Nível de acesso: escolha outro Dossiê ou fale com um administrador.'}
          </p>
        </InfoNote>
      )}
    </>
  );
}
