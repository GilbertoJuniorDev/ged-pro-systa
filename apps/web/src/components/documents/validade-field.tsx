import { DatePicker } from '@/components/ui/date-picker';

interface Props {
  readonly value: string;
  readonly onChange: (validade: string) => void;
}

/** Validade de um documento, com o que acontece depois dela: só o que o sistema já faz. */
export function ValidadeField({ value, onChange }: Props) {
  return (
    <div>
      <label className="mb-1 block text-sm text-muted-foreground" htmlFor="validade">
        Validade
      </label>
      <DatePicker id="validade" value={value} onChange={onChange} placeholder="Sem validade" />
      <p className="mt-1 text-xs text-muted-foreground">
        Opcional. Último dia em que o documento vale, como num alvará ou contrato. Depois dele, o documento aparece
        como vencido no Acervo e no Dashboard. O sistema não envia aviso.
      </p>
    </div>
  );
}
