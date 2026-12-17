import { NavLinkButton } from '@/components/ui/nav-link-button';

export function EnderecamentoCard() {
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-surface p-6 shadow-sm transition-all hover:border-muted-foreground hover:shadow-lg">
      <div className="flex items-center mb-4">
        <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-info/10 text-info">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </div>
        <div>
          <h3 className="font-bold text-foreground">Endereçamento</h3>
          <span className="rounded-full bg-info/10 px-2 py-0.5 text-xs font-medium text-info">Guarda física</span>
        </div>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Cadastre prédios, salas, estantes, prateleiras e caixas, e veja o que está guardado em cada local.
      </p>
      <div className="mt-auto">
        <NavLinkButton
          href="/admin/enderecamento"
          className="block w-full rounded-lg bg-info/10 px-4 py-2 text-left text-sm font-medium text-info transition-colors hover:bg-info/20"
        >
          Gerenciar Endereçamento
        </NavLinkButton>
      </div>
    </div>
  );
}
