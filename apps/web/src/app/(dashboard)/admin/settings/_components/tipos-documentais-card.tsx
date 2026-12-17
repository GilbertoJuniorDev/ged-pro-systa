import { NavLinkButton } from '@/components/ui/nav-link-button';

export function TiposDocumentaisCard() {
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-surface p-6 shadow-sm transition-all hover:border-muted-foreground hover:shadow-lg">
      <div className="flex items-center mb-4">
        <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-info/10 text-info">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h10M7 12h10M7 17h6M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" />
          </svg>
        </div>
        <div>
          <h3 className="font-bold text-foreground">Tipos documentais</h3>
          <span className="rounded-full bg-info/10 px-2 py-0.5 text-xs font-medium text-info">Protocolo</span>
        </div>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Mantenha a lista de Tipos documentais escolhidos ao Protocolar um documento.
      </p>
      <div className="mt-auto">
        <NavLinkButton
          href="/admin/tipos-documentais"
          className="block w-full rounded-lg bg-info/10 px-4 py-2 text-left text-sm font-medium text-info transition-colors hover:bg-info/20"
        >
          Gerenciar Tipos documentais
        </NavLinkButton>
      </div>
    </div>
  );
}
