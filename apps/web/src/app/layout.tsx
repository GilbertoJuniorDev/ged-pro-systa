import type { Metadata } from 'next';
import { SessionProvider } from 'next-auth/react';
import { PRODUCT_NAME } from '@ged/types';
import { auth } from '@/lib/auth';
import { FAVICON_SRC } from '@/lib/brand-files';
import { ThemeProvider } from '@/providers/theme-provider';
import { ThemeAwareToaster } from '@/providers/theme-aware-toaster';
import { QueryProvider } from '@/providers/query-provider';
import { NavigationProvider } from '@/providers/navigation-provider';
import { DigitadoAntes } from '@/providers/digitado-antes';
import { ErrorTrackingProvider } from '@/providers/error-tracking-provider';
import { SessionExpiryProvider } from '@/providers/session-expiry-provider';
import { getSystemAppearance } from '@/lib/appearance';
import { SystemAppearanceProvider } from '@/providers/appearance-provider';
import { buildSystemThemeCss } from '@/lib/theme-style';
import { fontVariables } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  // Cada página define só o próprio título; o nome do produto entra aqui.
  title: { default: PRODUCT_NAME, template: `%s — ${PRODUCT_NAME}` },
  description: 'Sistema de Gerenciamento Eletrônico de Documentos',
  icons: { icon: FAVICON_SRC },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  const appearance = await getSystemAppearance();
  const themeCss = buildSystemThemeCss(appearance);

  return (
    <html lang="pt-BR" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Renderizado no servidor, antes do primeiro paint — evita FOUC ao trocar a
            cor do sistema. Ver lib/appearance.ts (fetch) e lib/theme-style.ts (CSS). */}
        <style id="ged-theme-vars" dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body className="font-sans">
        <DigitadoAntes />
        <SessionProvider session={session}>
          <ThemeProvider>
            <QueryProvider>
              {/* Semeia o cache do React Query com a aparência que já buscamos acima --
                  sem isto o <Logo /> do sidebar refaz a mesma chamada no browser. */}
              <SystemAppearanceProvider appearance={appearance}>
                <NavigationProvider>{children}</NavigationProvider>
              </SystemAppearanceProvider>
            </QueryProvider>
            <SessionExpiryProvider />
            <ErrorTrackingProvider />
            <ThemeAwareToaster />
          </ThemeProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
