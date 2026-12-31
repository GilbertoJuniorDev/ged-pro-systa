import { InfoNote } from '@/components/ui/info-note';

interface Props {
  /** "Este dossiê" ou "Este arquivo". */
  readonly item: string;
  /** Nulo: a pessoa não conhece o departamento pelo nome. */
  readonly departamento: string | null;
}

/** Num item aberto por link que não é do Departamento ativo: de onde ele é. */
export function AvisoOutroDepartamento({ item, departamento }: Props) {
  return (
    <div className="mb-4">
      <InfoNote>
        <p>{`${item} é de outro departamento${departamento === null ? '' : `: ${departamento}`}.`}</p>
      </InfoNote>
    </div>
  );
}
