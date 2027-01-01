import { useId } from 'react';
import { DECISAO_AVALIACAO, type DecisaoAvaliacao } from '@ged/types';
import { cn } from '@/lib/utils';
import { DECISAO_ROTULO } from './decisao-registrada';

const EFEITO: Readonly<Record<DecisaoAvaliacao, string>> = {
  ELIMINAR: 'Pode entrar em uma Listagem de eliminação. Nada é apagado agora.',
  PERMANENTE: 'Pode ser recolhido, e então nunca mais é eliminado.',
  PRORROGAR: 'Sai da fila até a data escolhida, e depois volta para nova decisão.',
};

interface Props {
  readonly value: DecisaoAvaliacao | null;
  readonly onChange: (decisao: DecisaoAvaliacao) => void;
  readonly motivoParaNaoEliminar: string | undefined;
}

/** As três decisões possíveis, com o efeito de cada uma. */
export function DecisaoField({ value, onChange, motivoParaNaoEliminar }: Props) {
  const id = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium text-foreground">Decisão</legend>
      {Object.values(DECISAO_AVALIACAO).map((decisao) => {
        const motivo = decisao === DECISAO_AVALIACAO.ELIMINAR ? motivoParaNaoEliminar : undefined;
        const marcada = value === decisao;
        return (
          <label
            key={decisao}
            className={cn(
              'flex min-h-11 items-start gap-3 rounded-control border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring',
              marcada ? 'border-primary bg-primary-soft' : 'border-border',
              motivo ? 'cursor-not-allowed' : 'cursor-pointer hover:border-muted-foreground',
            )}
          >
            <input
              type="radio"
              name={id}
              checked={marcada}
              disabled={motivo !== undefined}
              onChange={() => onChange(decisao)}
              className="mt-0.5 size-4 shrink-0 accent-primary focus:outline-none"
            />
            <span className="min-w-0">
              <span className={cn('block font-medium', motivo ? 'text-muted-foreground' : 'text-foreground')}>
                {DECISAO_ROTULO[decisao]}
              </span>
              <span className="block text-muted-foreground">{motivo ?? EFEITO[decisao]}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
