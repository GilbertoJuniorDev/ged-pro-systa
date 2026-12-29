import { WifiOff } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

/** Sem resposta da API não se sabe onde a pessoa trabalha nem o que pode. */
export function FalhaNoPerfil({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        icon={<WifiOff className="h-8 w-8" strokeWidth={1.5} aria-hidden="true" />}
        title="Não foi possível carregar os seus departamentos."
        suggestions={['Verifique a conexão e tente de novo.']}
        action={
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 min-h-11 cursor-pointer rounded-pill bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tentar novamente
          </button>
        }
      />
    </div>
  );
}
