import { redirect } from 'next/navigation';
import { canWorkWithoutDepartment, DEPARTMENT_SELECTION_ROUTE, soConsultaInativo } from '@/lib/active-department';
import { auth } from '@/lib/auth';
import { fetchPerfil, PERFIL_TIMEOUT_MS } from '@/lib/perfil';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { PerfilProvider } from '@/providers/perfil-provider';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export default async function DashboardLayout({ children }: DashboardLayoutProps) {
  const session = await auth();

  if (!session) {
    redirect('/login');
  }

  // Por rota quem decide é o middleware; aqui, o caso em que nenhuma tela pode abrir.
  const { user: quem } = session;
  if (!quem.departamentoAtivo && !canWorkWithoutDepartment(quem) && !soConsultaInativo(quem)) {
    redirect(DEPARTMENT_SELECTION_ROUTE);
  }

  // Só ao abrir a página: navegar entre as telas não passa de novo por aqui, e o `PerfilProvider` o
  // mantém em dia. Sem resposta, a tela abre assim mesmo e o navegador tenta ler.
  const perfil = await fetchPerfil(session.user.accessToken, AbortSignal.timeout(PERFIL_TIMEOUT_MS)).catch(() => null);

  const { name, email, superAdmin } = session.user;

  return (
    <PerfilProvider inicial={perfil}>
      <DashboardShell user={{ name, email, superAdmin }}>{children}</DashboardShell>
    </PerfilProvider>
  );
}
