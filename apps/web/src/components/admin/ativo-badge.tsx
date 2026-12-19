/** Status Ativo ou Inativo dos cadastros de administração. */
export function AtivoBadge({ isActive }: { readonly isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
        isActive ? 'ring-1 ring-inset ring-success/40 text-success' : 'bg-foreground/10 text-muted-foreground'
      }`}
    >
      {isActive ? 'Ativo' : 'Inativo'}
    </span>
  );
}
