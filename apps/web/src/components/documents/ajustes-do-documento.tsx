'use client';

import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { LABEL_CLASS } from '@/components/ui/form-styles';
import type { CamposDeTodos } from './documento-da-lista';
import type { Ajustes } from './documentos-escolhidos';
import { useOpcoesDeTipoDocumental } from './opcoes-de-tipo-documental';

const ACAO =
  'min-h-11 cursor-pointer rounded-sm text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface Props {
  readonly campo: string;
  readonly ajustes: Ajustes;
  readonly deTodos: CamposDeTodos;
  readonly onChange: (ajustes: Ajustes) => void;
}

/** Tipo documental, Data do documento e Validade de um só. Começam com os de todos. */
export function AjustesDoDocumento({ campo, ajustes, deTodos, onChange }: Props) {
  const tipos = useOpcoesDeTipoDocumental();
  const valores = { ...deTodos, ...ajustes };

  return (
    <div className="space-y-2 pt-1">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0">
          <label htmlFor={`${campo}-tipo`} className={LABEL_CLASS}>
            Tipo documental
          </label>
          <Combobox
            id={`${campo}-tipo`}
            value={valores.tipoDocumentalId}
            onValueChange={(tipoDocumentalId) => onChange({ ...ajustes, tipoDocumentalId })}
            options={tipos}
            placeholder="Selecione o Tipo documental"
            searchPlaceholder="Buscar tipo..."
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${campo}-data`} className={LABEL_CLASS}>
            Data do documento
          </label>
          <DatePicker
            id={`${campo}-data`}
            value={valores.dataDocumento}
            onChange={(dataDocumento) => onChange({ ...ajustes, dataDocumento })}
            placeholder="Data do documento"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${campo}-validade`} className={LABEL_CLASS}>
            Validade
          </label>
          <DatePicker
            id={`${campo}-validade`}
            value={valores.validade}
            onChange={(validade) => onChange({ ...ajustes, validade })}
            placeholder="Sem validade"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5">
        {valores.validade !== '' && (
          <button type="button" className={ACAO} onClick={() => onChange({ ...ajustes, validade: '' })}>
            Deixar sem validade
          </button>
        )}
        {Object.keys(ajustes).length > 0 && (
          <button type="button" className={ACAO} onClick={() => onChange({})}>
            Voltar aos campos de todos
          </button>
        )}
      </div>
    </div>
  );
}
