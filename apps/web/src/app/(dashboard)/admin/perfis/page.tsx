import type { Metadata } from 'next';
import { PerfisPermissoes } from '@/components/admin/perfis/perfis-permissoes';

export const metadata: Metadata = {
  title: 'Perfis e permissões',
};

export default function AdminPerfisPage() {
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground">Perfis e permissões</h1>
        <p className="text-muted-foreground">Veja e ajuste o que cada perfil pode fazer no sistema.</p>
      </div>

      <PerfisPermissoes />
    </main>
  );
}
