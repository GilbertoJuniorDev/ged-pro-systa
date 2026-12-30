'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/hooks/use-auth';
import { usePerfil } from '@/hooks/use-perfil';
import { DEPARTMENT_SELECTION_ROUTE, isSettingsPath, needsDepartmentSelection } from '@/lib/active-department';
import { rememberDepartment } from '@/lib/last-department';
import { FalhaNoPerfil } from './falha-no-perfil';
import { MobileTopBar } from './mobile-top-bar';
import { NavigationProgress } from './navigation-progress';
import { Sidebar } from './sidebar';
import { Tarja } from './tarja';
import { useDepartmentSwitch } from './use-department-switch';

interface DashboardShellProps {
  readonly user: {
    readonly name?: string | null;
    readonly email?: string | null;
    readonly superAdmin?: boolean;
  };
  readonly children: React.ReactNode;
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const { user: sessionUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { contentVersion, isResetting, ...departmentSwitch } = useDepartmentSwitch();
  const { perfil, falhou, tentarDeNovo } = usePerfil();
  // Sem o perfil não se sabe o que a pessoa pode: a tela de trabalho espera por ele.
  const needsPerfil = perfil === null && !isSettingsPath(pathname);
  // O middleware cobre as navegações; aqui, a aba parada cujo departamento perdeu o acesso.
  const needsSelection = sessionUser != null && needsDepartmentSelection(sessionUser, pathname, searchParams);

  useEffect(() => {
    if (needsSelection) router.replace(DEPARTMENT_SELECTION_ROUTE);
  }, [needsSelection, router]);

  const userId = sessionUser?.sub;
  const activeId = sessionUser?.departamentoAtivo?.id;
  useEffect(() => {
    if (userId && activeId) rememberDepartment(userId, activeId);
  }, [userId, activeId]);

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      <NavigationProgress />
      <Sidebar user={user} isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex h-full min-w-0 flex-1 flex-col animate-fade-in">
        <MobileTopBar onOpenMenu={() => setSidebarOpen(true)} isMenuOpen={sidebarOpen} />
        <Tarja departmentSwitch={departmentSwitch} />
        <div key={contentVersion} className="flex-1 overflow-y-auto">
          {needsPerfil && falhou ? (
            <FalhaNoPerfil onRetry={tentarDeNovo} />
          ) : needsSelection || needsPerfil || isResetting ? (
            <div className="flex h-full items-center justify-center">
              <Spinner />
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}
