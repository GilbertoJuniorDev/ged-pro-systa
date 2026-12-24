'use client';

import { ORIGEM_DOCUMENTO } from '@/types';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { ORIGEM_LABEL } from '@/lib/origem-documento';
import { InteressadoFields } from './interessado-fields';
import { useTiposDocumentais } from '@/hooks/use-tipos-documentais';
import type { ProtocoloValue } from './protocolo-schema';

const ORIGEM_OPTIONS: readonly ComboboxOption[] = [
  { value: ORIGEM_DOCUMENTO.NATO_DIGITAL, label: ORIGEM_LABEL.NATO_DIGITAL },
  { value: ORIGEM_DOCUMENTO.DIGITALIZADO, label: ORIGEM_LABEL.DIGITALIZADO },
];

function isOrigem(value: string): value is ProtocoloValue['origem'] {
  return Object.values<string>(ORIGEM_DOCUMENTO).includes(value);
}

interface Props {
  readonly value: ProtocoloValue;
  readonly onChange: (value: ProtocoloValue) => void;
  readonly errors?: Partial<Record<keyof ProtocoloValue, string>>;
}

/** Data do documento, Tipo documental, origem e Interessado, informados ao Protocolar. */
export function ProtocoloFields({ value, onChange, errors = {} }: Props) {
  const { data: tiposDocumentais } = useTiposDocumentais();
  // Só os ativos podem ser escolhidos; os inativos seguem nos documentos que já os usam.
  const tipoOptions: ComboboxOption[] = (tiposDocumentais ?? [])
    .filter((tipo) => tipo.isActive)
    .map((tipo) => ({ value: tipo.id, label: tipo.nome }));

  function set<K extends keyof ProtocoloValue>(campo: K, novo: ProtocoloValue[K]) {
    onChange({ ...value, [campo]: novo });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm text-muted-foreground mb-1" htmlFor="dataDocumento">
            Data do documento <span className="text-danger">*</span>
          </label>
          <DatePicker
            id="dataDocumento"
            value={value.dataDocumento}
            onChange={(data) => set('dataDocumento', data)}
            placeholder="Data do documento"
            error={!!errors.dataDocumento}
          />
          {errors.dataDocumento ? (
            <p className="text-danger text-xs mt-1">{errors.dataDocumento}</p>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              Data em que o documento foi produzido, não a do protocolo.
            </p>
          )}
        </div>
        <div>
          <label className="block text-sm text-muted-foreground mb-1" htmlFor="tipoDocumentalId">
            Tipo documental <span className="text-danger">*</span>
          </label>
          <Combobox
            id="tipoDocumentalId"
            value={value.tipoDocumentalId ?? ''}
            onValueChange={(tipoDocumentalId) => set('tipoDocumentalId', tipoDocumentalId)}
            options={tipoOptions}
            placeholder="Selecione o Tipo documental"
            searchPlaceholder="Buscar tipo..."
            error={!!errors.tipoDocumentalId}
          />
          {errors.tipoDocumentalId && (
            <p className="text-danger text-xs mt-1">{errors.tipoDocumentalId}</p>
          )}
        </div>
        <div>
          <label className="block text-sm text-muted-foreground mb-1" htmlFor="origem">
            Origem <span className="text-danger">*</span>
          </label>
          <Combobox
            id="origem"
            value={value.origem ?? ''}
            onValueChange={(origem) => {
              if (isOrigem(origem)) set('origem', origem);
            }}
            options={ORIGEM_OPTIONS}
            placeholder="Selecione a origem"
            error={!!errors.origem}
          />
          {errors.origem && <p className="text-danger text-xs mt-1">{errors.origem}</p>}
        </div>
      </div>

      <InteressadoFields
        value={value}
        onChange={(interessado) => onChange({ ...value, ...interessado })}
        errors={errors}
      />
    </div>
  );
}
