import { Check } from 'lucide-react';
import { STATUS_LISTAGEM, type ListagemDto } from '@ged/types';
import { cn, formatarDataCivil } from '@/lib/utils';
import { QuemEQuando } from '../avaliacao/decisao-registrada';

/** Quantas das quatro etapas já terminaram. Aprovada, falta o Edital, ou só a execução se ele não for exigido. */
const CONCLUIDAS = {
  [STATUS_LISTAGEM.MONTADA]: 1,
  [STATUS_LISTAGEM.APROVADA]: 2,
  [STATUS_LISTAGEM.EM_EDITAL]: 2,
  [STATUS_LISTAGEM.EXECUTADA]: 4,
} as const;

interface Props {
  readonly listagem: ListagemDto & { readonly status: keyof typeof CONCLUIDAS };
}

const Detalhe = ({ children }: { readonly children: string }) => (
  <span className="block text-xs text-muted-foreground tabular-nums">{children}</span>
);

/** O caminho da Listagem: montada, aprovada, Edital e execução. */
export function EtapasDaListagem({ listagem }: Props) {
  const concluidas = CONCLUIDAS[listagem.status];
  const { decididaEm, editalPublicadoEm, editalAte, executadaEm } = listagem;
  const etapas = [
    {
      nome: 'Listagem montada',
      detalhe: <QuemEQuando nome={listagem.montadaPorNome} instante={listagem.montadaEm} />,
    },
    {
      nome: 'Aprovação',
      detalhe: decididaEm && <QuemEQuando nome={listagem.decididaPorNome} instante={decididaEm} />,
    },
    {
      nome: 'Edital de ciência',
      detalhe:
        editalPublicadoEm && editalAte ? (
          <Detalhe>{`De ${formatarDataCivil(editalPublicadoEm)} a ${formatarDataCivil(editalAte)}`}</Detalhe>
        ) : (
          <Detalhe>{listagem.status === STATUS_LISTAGEM.EXECUTADA ? 'Não exigido' : 'Quando a empresa o exige'}</Detalhe>
        ),
    },
    {
      nome: 'Execução e termo',
      detalhe: executadaEm && <QuemEQuando nome={listagem.executadaPorNome} instante={executadaEm} />,
    },
  ];

  return (
    <ol aria-label="Etapas da Eliminação" className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {etapas.map(({ nome, detalhe }, i) => {
        const feita = i < concluidas;
        const atual = i === concluidas;
        return (
          <li
            key={nome}
            aria-current={atual ? 'step' : undefined}
            className={cn('flex gap-3 rounded-card border bg-surface p-4', atual ? 'border-primary' : 'border-border')}
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ring-1 ring-inset',
                feita && 'text-success ring-success/40',
                atual && 'bg-primary text-primary-foreground ring-primary',
                !feita && !atual && 'text-muted-foreground ring-border',
              )}
            >
              {feita ? <Check className="size-4" /> : i + 1}
            </span>
            <div className="min-w-0 wrap-anywhere">
              <span className="block text-sm font-medium text-foreground">{nome}</span>
              <span className="block text-xs text-muted-foreground">
                {feita ? 'Concluída' : atual ? 'Etapa atual' : 'A fazer'}
              </span>
              {detalhe}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
