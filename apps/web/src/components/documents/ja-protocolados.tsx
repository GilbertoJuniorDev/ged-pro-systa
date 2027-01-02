import { InfoNote } from '@/components/ui/info-note';
import type { EnvioRegistrado } from './use-envio-de-varios';

/** No formulário, enquanto se corrigem os que falharam: os que já têm número não vão de novo. */
export function JaProtocolados({ envios }: { readonly envios: readonly EnvioRegistrado[] }) {
  if (envios.length === 0) return null;
  return (
    <InfoNote>
      <p>{envios.length === 1 ? 'Já protocolado, e não vai de novo:' : 'Já protocolados, e não vão de novo:'}</p>
      <ul className="space-y-1">
        {envios.map(({ pedido, documento }) => (
          <li key={pedido.id}>
            {documento.nome}: <span className="font-medium tabular-nums">{documento.numeroProtocolo}</span>
          </li>
        ))}
      </ul>
    </InfoNote>
  );
}
