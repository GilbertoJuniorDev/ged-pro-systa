import { redirect } from 'next/navigation';
import {
  canWorkWithoutDepartment,
  DEPARTMENT_SELECTION_ROUTE,
  findActiveDepartment,
} from '@/lib/active-department';
import { auth } from '@/lib/auth';
import { DashboardShell } from '@/components/layout/dashboard-shell';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

interface SessionUser {
  name?: string | null;
  email?: string | null;
  role?: string;
}

export default async function DashboardLayout({ children }: DashboardLayoutProps) {
  const session = await auth();

  if (!session) {
    redirect('/login');
  }

  // Por rota quem decide é o middleware; aqui, o caso em que nenhuma tela pode abrir.
  if (!findActiveDepartment(session.user) && !canWorkWithoutDepartment(session.user)) {
    redirect(DEPARTMENT_SELECTION_ROUTE);
  }

  const user: SessionUser = {
    name: session.user?.name,
    email: session.user?.email,
    role: (session.user as unknown as { role?: string })?.role,
  };

  return (
    <DashboardShell user={user}>{children}</DashboardShell>
  );
}
