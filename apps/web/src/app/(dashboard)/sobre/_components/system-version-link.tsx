'use client';

import { NavLinkButton } from '@/components/ui/nav-link-button';
import { useAuth } from '@/hooks/use-auth';
import { isFullAccessRole } from '@/hooks/use-permissions';

/** Caminho para a tela técnica, que só administradores abrem e não tem item no menu. */
export function SystemVersionLink() {
  const { user } = useAuth();
  if (!isFullAccessRole(user?.role)) return null;
  return (
    <NavLinkButton
      href="/admin/sobre"
      className="inline-flex min-h-11 items-center self-start rounded-pill border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
    >
      Versão do Sistema
    </NavLinkButton>
  );
}
