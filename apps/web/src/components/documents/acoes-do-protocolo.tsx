import Link from 'next/link';
import { InfoNote } from '@/components/ui/info-note';

interface AvisoDepartamentoTrocadoProps {
  /** Nome do Departamento ativo agora. */
  readonly ativo: string;
  /** Nome do departamento em que o protocolo começou. */
  readonly destino: string | undefined;
  readonly onUsarAtivo: () => void;
}

/** O Departamento ativo mudou em outra aba: o envio espera a pessoa dizer para onde vai. */
export function AvisoDepartamentoTrocado({ ativo, destino, onUsarAtivo }: AvisoDepartamentoTrocadoProps) {
  return (
    <InfoNote>
      <p>
        O Departamento ativo agora é {ativo}, trocado em outra aba, e este protocolo começou em{' '}
        {destino ?? 'outro departamento'}. Para continuar aqui, use {ativo} e escolha de novo onde
        guardar.
      </p>
      <button
        type="button"
        onClick={onUsarAtivo}
        className="min-h-11 cursor-pointer font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Usar {ativo}
      </button>
    </InfoNote>
  );
}

interface AcoesDoProtocoloProps {
  readonly quantidade: number;
  readonly isPending: boolean;
  readonly bloqueado: boolean;
}

export function AcoesDoProtocolo({ quantidade, isPending, bloqueado }: AcoesDoProtocoloProps) {
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <Link
        href="/documents"
        className="flex min-h-11 items-center justify-center rounded-pill px-5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Cancelar
      </Link>
      <button
        type="submit"
        disabled={isPending || bloqueado}
        className="min-h-11 cursor-pointer rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? 'Protocolando…' : quantidade > 1 ? `Protocolar ${quantidade} documentos` : 'Protocolar documento'}
      </button>
    </div>
  );
}
