'use client';

import { useState } from 'react';
import { Sidebar } from './sidebar';
import { MobileTopBar } from './mobile-top-bar';
import { NavigationProgress } from './navigation-progress';

interface DashboardShellProps {
  readonly user: {
    readonly name?: string | null;
    readonly email?: string | null;
    readonly role?: string;
  };
  readonly viewMode?: 'department' | 'admin' | null;
  readonly selectedDepartmentId?: string | null;
  readonly departamentos?: readonly { id: string; nome: string }[];
  readonly children: React.ReactNode;
}

export function DashboardShell({
  user,
  viewMode,
  selectedDepartmentId,
  departamentos,
  children,
}: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      <NavigationProgress />
      <Sidebar
        user={user}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        viewMode={viewMode}
        selectedDepartmentId={selectedDepartmentId}
        departamentos={departamentos}
      />
      <div className="flex h-full min-w-0 flex-1 flex-col animate-fade-in">
        <MobileTopBar onOpenMenu={() => setSidebarOpen(true)} isMenuOpen={sidebarOpen} />
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>
      </div>
    </div>
  );
}
