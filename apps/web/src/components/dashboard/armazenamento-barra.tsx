import type { ArmazenamentoEmpresa } from '@ged/types';
import { cn } from '@/lib/utils';

const QUASE_CHEIO = 90;

/** Quanto do armazenamento contratado a empresa já usou. Sem limite contratado, não aparece. */
export function ArmazenamentoBarra({ usadoBytes, contratadoBytes }: ArmazenamentoEmpresa) {
  if (contratadoBytes === null) return null;
  const percentual = Math.round((usadoBytes / contratadoBytes) * 100);
  const excedido = usadoBytes > contratadoBytes;
  const parte = percentual === 0 && usadoBytes > 0 ? 'Menos de 1%' : `${percentual}%`;
  const texto = excedido ? 'Acima do contratado' : `${parte} do contratado`;

  return (
    <div className="mt-2">
      <div
        role="progressbar"
        aria-label="Armazenamento usado"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(percentual, 100)}
        aria-valuetext={texto}
        className="h-2 overflow-hidden rounded-pill bg-foreground/15"
      >
        <div
          className={cn(
            'h-full rounded-pill',
            excedido ? 'bg-danger' : percentual >= QUASE_CHEIO ? 'bg-warning' : 'bg-primary',
          )}
          style={{ width: `${Math.min(percentual, 100)}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-foreground">{texto}</p>
    </div>
  );
}
