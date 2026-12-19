interface Props {
  readonly nome: string;
  readonly onClassificar: () => void;
}

/** Abaixo de "Não classificado", num avulso do GED: o botão que resolve a pendência. */
export function ClassificarNaLinha({ nome, onClassificar }: Props) {
  return (
    <button
      type="button"
      aria-label={`Classificar: ${nome}`}
      onClick={onClassificar}
      className="inline-flex min-h-11 cursor-pointer items-center rounded-pill border border-primary/40 px-4 text-sm font-medium text-primary transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 md:px-3 md:text-xs"
    >
      Classificar
    </button>
  );
}
