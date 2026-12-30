import { InfoNote } from '@/components/ui/info-note';

interface Props {
  /** "Este documento", "Este dossiê" ou "Este arquivo". */
  readonly item: string;
  /** Nulo: a pessoa não conhece o departamento pelo nome. */
  readonly departamento?: string | null;
}

/** Num item de um departamento inativo, aberto por link: por que nada nele pode ser alterado. */
export function AvisoDepartamentoInativo({ item, departamento }: Props) {
  return (
    <div className="mb-4">
      <InfoNote>
        <p>
          {item} é de um departamento inativo{departamento ? `: ${departamento}` : ''}. É só para leitura: nada nele pode
          ser alterado até o departamento ser reativado.
        </p>
      </InfoNote>
    </div>
  );
}
