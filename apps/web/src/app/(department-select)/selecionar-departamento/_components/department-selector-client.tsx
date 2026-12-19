'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { Building2, FolderX, Loader2, LogOut, Settings } from 'lucide-react';
import { Logo } from '@/components/branding/logo';
import type { SessionDepartment } from '@/lib/active-department';
import { cn } from '@/lib/utils';

const FOOTER_ACTION =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface DepartmentSelectorClientProps {
  readonly departamentos: readonly SessionDepartment[];
  /** Administrador sem departamentos: pode ir cadastrá-los. */
  readonly canOpenSettings: boolean;
  readonly name: string;
}

export function DepartmentSelectorClient({
  departamentos,
  canOpenSettings,
  name,
}: DepartmentSelectorClientProps) {
  const router = useRouter();
  const { update } = useSession();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const isBusy = pendingId !== null;
  const firstName = name?.trim().split(' ')[0] || 'usuário';

  async function handleSelectDepartment(departamento: SessionDepartment) {
    if (isBusy) return;
    setPendingId(departamento.id);
    try {
      const session = await update({ selectedDepartmentId: departamento.id });
      if (session?.user?.selectedDepartmentId !== departamento.id) {
        throw new Error('Departamento recusado pela sessão');
      }
      router.push('/');
    } catch {
      toast.error('Não foi possível selecionar o departamento. Tente novamente.');
      router.refresh(); // a lista pode ter mudado
      setPendingId(null);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-canvas">
      {/* Fundo decorativo */}
      <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-primary opacity-10 mix-blend-multiply blur-3xl" />
      <div className="pointer-events-none absolute -left-24 bottom-0 h-96 w-96 rounded-full bg-secondary opacity-10 mix-blend-multiply blur-3xl" />

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-16 sm:px-10">
        <div className="w-full max-w-4xl animate-fade-in">
          {/* Logo */}
          <div className="mb-10 flex items-center justify-center">
            <Logo scope="system" />
          </div>

          {/* Cabeçalho */}
          <div className="mb-10 text-center">
            <h1 className="mb-2 text-3xl font-bold text-foreground sm:text-4xl">
              Olá, {firstName}
            </h1>
            <p className="text-lg text-muted-foreground">
              {departamentos.length > 0
                ? 'Selecione um departamento para continuar'
                : 'Não há departamento disponível para você'}
            </p>
          </div>

          {/* Grid de departamentos ou estado vazio */}
          {departamentos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border bg-surface/50 px-6 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-background text-muted-foreground">
                <FolderX className="h-7 w-7" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  Nenhum departamento disponível
                </h2>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  {canOpenSettings
                    ? 'O sistema ainda não tem departamentos ativos. Cadastre ou reative um em Configurações para começar a trabalhar.'
                    : 'Você não está vinculado a nenhum departamento ativo. Peça acesso a um administrador.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {departamentos.map((departamento) => {
                const isThisPending = pendingId === departamento.id;
                return (
                  <button
                    key={departamento.id}
                    type="button"
                    onClick={() => handleSelectDepartment(departamento)}
                    disabled={isBusy}
                    aria-busy={isThisPending}
                    className={cn(
                      'group relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-border bg-surface px-6 py-8 text-center transition-all duration-200',
                      'hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft hover:shadow-lg',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      'active:scale-[0.98]',
                      isBusy && !isThisPending && 'pointer-events-none opacity-50',
                      isThisPending && 'border-primary bg-primary-soft',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary transition-colors duration-200',
                        'group-hover:bg-primary group-hover:text-primary-foreground',
                        isThisPending && 'bg-primary text-primary-foreground',
                      )}
                    >
                      {isThisPending ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Building2 className="h-5 w-5" />
                      )}
                    </span>
                    <span className="text-base font-semibold text-foreground">
                      {departamento.nome}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <div className="relative z-10 flex flex-wrap justify-end gap-2 px-6 pb-6 sm:px-10">
        {canOpenSettings && (
          <Link href="/admin/departamentos" className={FOOTER_ACTION}>
            <Settings className="size-4" aria-hidden="true" />
            Abrir Configurações
          </Link>
        )}
        <button type="button" onClick={() => signOut({ callbackUrl: '/login' })} className={FOOTER_ACTION}>
          <LogOut className="size-4" aria-hidden="true" />
          Sair
        </button>
      </div>
    </div>
  );
}
