import { NavLinkButton } from '@/components/ui/nav-link-button';

export function PlanoClassificacaoCard() {
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-surface p-6 shadow-sm transition-all hover:border-muted-foreground hover:shadow-lg">
      <div className="flex items-center mb-4">
        <div className="mr-4 flex h-12 w-12 items-center justify-center rounded-xl bg-info/10 text-info">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M8 12h12M12 18h8M4 6v12h4" />
          </svg>
        </div>
        <div>
          <h3 className="font-bold text-foreground">Plano de Classificação</h3>
          <span className="rounded-full bg-info/10 px-2 py-0.5 text-xs font-medium text-info">Gestão documental</span>
        </div>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Cadastre as Classes do Acervo e publique versões da Temporalidade de cada Classe folha.
      </p>
      <div className="mt-auto">
        <NavLinkButton
          href="/admin/plano-classificacao"
          className="block w-full rounded-lg bg-info/10 px-4 py-2 text-left text-sm font-medium text-info transition-colors hover:bg-info/20"
        >
          Gerenciar Plano de Classificação
        </NavLinkButton>
      </div>
    </div>
  );
}
