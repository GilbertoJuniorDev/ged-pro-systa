interface Props {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}

/** Um dado do formulário que a pessoa vê, mas não preenche. */
export function ReadOnlyField({ label, value, hint }: Props) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-sm text-muted-foreground">{label}</p>
      <p className="rounded-lg border border-border bg-foreground/5 px-3 py-2 text-sm wrap-anywhere text-foreground">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
