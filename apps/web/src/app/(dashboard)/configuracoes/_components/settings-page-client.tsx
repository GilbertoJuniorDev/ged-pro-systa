'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NavIcon } from '@/components/layout/nav-icon';
import { hasHref } from '@/components/layout/nav-state';
import { SETTINGS_HREF } from '@/components/layout/sidebar-nav-items';
import { useNavSections } from '@/components/layout/use-nav-sections';
import { useNavigation } from '@/providers/navigation-provider';

/** Entrada de Configurações: um cartão por item do menu, com os mesmos nomes e ordem. */
export function SettingsPageClient() {
  const pathname = usePathname();
  const { startNavigation } = useNavigation();
  const settings = useNavSections()
    .flatMap(({ items }) => items)
    .find(({ href }) => href === SETTINGS_HREF);
  const items = (settings?.children ?? []).filter(hasHref);

  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground">{settings?.label}</h1>
        <p className="text-muted-foreground">Cadastros, aparência e informações do sistema.</p>
      </div>

      <ul aria-label="Itens de Configurações" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map(({ href, label, description, iconPaths }) => (
          <li key={href}>
            <Link
              href={href}
              onClick={() => {
                if (href !== pathname) startNavigation();
              }}
              className="flex h-full items-start gap-4 rounded-card border border-border glass p-5 shadow-sm transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                <NavIcon paths={iconPaths} />
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold text-foreground">{label}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
