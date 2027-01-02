import Link from 'next/link';
import { CircleCheck, Clock, TriangleAlert, Upload } from 'lucide-react';
import { explicarFalha, podeTerRegistrado, ProgressoDoEnvio } from './envio-do-protocolo';
import type { Envio } from './use-envio-de-varios';

const LINK =
  'inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-primary underline underline-offset-4 transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const ICONE = {
  aguardando: <Clock className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  enviando: <Upload className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />,
  registrado: <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />,
  falhou: <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />,
} as const;

function Situacao({ envio, progresso }: Props) {
  switch (envio.situacao) {
    case 'aguardando':
      return <p className="text-sm text-muted-foreground">Aguardando a vez</p>;
    case 'enviando':
      return <ProgressoDoEnvio percent={progresso} />;
    case 'registrado':
      return (
        <>
          <p className="text-sm text-muted-foreground">
            Número de protocolo{' '}
            <span className="text-base font-semibold text-foreground tabular-nums">
              {envio.documento.numeroProtocolo}
            </span>
          </p>
          {envio.documento.jaRegistrado && (
            <p className="text-sm text-foreground">
              Já tinha sido registrado na tentativa anterior, e não foi criado de novo. Se você mudou algum campo depois
              dela, a mudança não foi gravada.
            </p>
          )}
        </>
      );
    case 'falhou':
      return (
        <>
          <p className="text-sm font-medium text-danger">{explicarFalha(envio.falha)[0]}</p>
          {podeTerRegistrado(envio.falha) && (
            <p className="text-sm text-foreground">
              Pode ser tentado de novo: se já tiver sido registrado, não será criado outra vez.
            </p>
          )}
        </>
      );
  }
}

interface Props {
  readonly envio: Envio;
  /** Do que está sendo enviado. */
  readonly progresso: number;
}

/** Como está um dos documentos: na fila, em envio, registrado com o número, ou não registrado e por quê. */
export function LinhaDoEnvio({ envio, progresso }: Props) {
  const registrado = envio.situacao === 'registrado' ? envio.documento : null;
  const nome = registrado?.nome ?? envio.pedido.nome;

  return (
    <li className="flex gap-3 rounded-control border border-border bg-background p-3 sm:p-4">
      {ICONE[envio.situacao]}
      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
        <p className="text-sm font-medium text-foreground">{nome}</p>
        <Situacao envio={envio} progresso={progresso} />
        {registrado && (
          <Link href={`/documents/${registrado.id}`} aria-label={`Ver documento ${nome}`} className={LINK}>
            Ver documento
          </Link>
        )}
      </div>
    </li>
  );
}
