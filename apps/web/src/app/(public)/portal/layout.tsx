import type { ReactNode } from 'react';
import { getPortalAppearance } from '@/lib/appearance';
import { PortalAppearanceProvider } from '@/providers/appearance-provider';
import { buildPortalThemeCss, PORTAL_THEME_CLASS } from '@/lib/theme-style';
import { PortalHeader } from './_components/portal-header';
import { PortalFooter } from './_components/portal-footer';
import { PortalToasts } from './_components/portal-toasts';

// Casca do Portal: NÃO usa DashboardShell nem checa sessão (a rota é liberada em middleware.ts
// para visitantes anônimos e usuários logados). Sempre no Tema claro, com a Paleta da Aparência
// do Portal: `light` escolhe a versão do Logo, e PORTAL_THEME_CLASS recebe os tokens.
export default async function PortalLayout({ children }: { children: ReactNode }) {
  const appearance = await getPortalAppearance();
  const themeCss = buildPortalThemeCss(appearance);

  return (
    <div className={`${PORTAL_THEME_CLASS} light flex min-h-screen flex-col bg-canvas text-foreground`}>
      {/* Renderizado no servidor, antes do primeiro paint — evita FOUC. Ver
          lib/appearance.ts (fetch) e lib/theme-style.ts (CSS).

          O Portal divide o <html> e o :root com o Sistema, então os tokens dele têm escopo neste
          <div>. Janelas e suspensos abrem na camada superior do navegador sem sair daqui e os
          herdam; um `createPortal` em document.body escaparia. Os avisos
          (toasts) fora de janela moram no `PortalToasts`, pela mesma razão. */}
      <style id="ged-portal-theme-vars" dangerouslySetInnerHTML={{ __html: themeCss }} />
      <PortalAppearanceProvider appearance={appearance}>
        <PortalHeader />
        <main className="flex-1">{children}</main>
        <PortalFooter footerMessage={appearance.footerMessage} />
        <PortalToasts />
      </PortalAppearanceProvider>
    </div>
  );
}
