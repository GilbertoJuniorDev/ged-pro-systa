import type { Metadata } from 'next';
import { SettingsPageClient } from './_components/settings-page-client';

export const metadata: Metadata = {
  title: 'Configurações',
};

// Abre para todos os usuários: cada um vê só os itens que já pode abrir.
export default function SettingsPage() {
  return <SettingsPageClient />;
}
