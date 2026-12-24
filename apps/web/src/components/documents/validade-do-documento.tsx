import type { DocumentDto } from '@/types';
import { formatarDataCivil } from '@/lib/utils';

/**
 * Validade de um Documento, com o selo "Vencido". Quem decide se venceu é a API (`vencido`): no
 * próprio dia do vencimento ainda vale, no calendário de São Paulo.
 */
export function ValidadeDoDocumento({
  documento,
}: {
  readonly documento: Pick<DocumentDto, 'validade' | 'vencido'>;
}) {
  if (documento.validade === null) return <>Sem validade</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="whitespace-nowrap tabular-nums">{formatarDataCivil(documento.validade)}</span>
      {documento.vencido && (
        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium text-danger ring-1 ring-danger/40 ring-inset">
          Vencido
        </span>
      )}
    </span>
  );
}
