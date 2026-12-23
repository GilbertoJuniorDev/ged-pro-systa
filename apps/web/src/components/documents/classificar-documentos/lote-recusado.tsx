interface Props {
  /** Itens ainda selecionados que impediram o lote. Vazio quando a falha foi outra. */
  readonly itens: readonly { readonly id: string; readonly nome: string; readonly motivo: string }[];
  readonly mensagem: string;
  readonly onTirar: () => void;
}

/** Por que o lote não foi classificado. A seleção e a Classe continuam como estavam. */
export function LoteRecusado({ itens, mensagem, onTirar }: Props) {
  return (
    <div
      role="alert"
      className="rounded-control border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-foreground sm:col-span-2"
    >
      {itens.length === 0 ? (
        <p>
          <span className="font-semibold">A classificação não foi concluída.</span> {mensagem} A
          seleção e a Classe foram mantidas.
        </p>
      ) : (
        <>
          <p>
            <span className="font-semibold">Nenhum item foi classificado.</span>{' '}
            {itens.length === 1
              ? 'Este item impede o lote:'
              : `Estes ${itens.length} itens impedem o lote:`}
          </p>
          <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5">
            {itens.map(({ id, nome, motivo }) => (
              <li key={id}>
                <span className="font-medium">{nome}</span>: {motivo}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onTirar}
            className="mt-2 inline-flex min-h-11 cursor-pointer items-center rounded-pill border border-border bg-surface px-4 font-medium text-foreground transition-colors hover:border-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tirar da seleção
          </button>
        </>
      )}
    </div>
  );
}
