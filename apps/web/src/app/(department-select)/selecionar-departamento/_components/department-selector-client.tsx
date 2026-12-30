'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { CircleAlert, FolderX, LogOut, Settings } from 'lucide-react';
import { Logo } from '@/components/branding/logo';
import { FalhaNoPerfil } from '@/components/layout/falha-no-perfil';
import { usePendencias } from '@/hooks/use-pendencias';
import type { SessionDepartment } from '@/lib/active-department';
import { cn } from '@/lib/utils';
import { MAX_WITHOUT_SEARCH } from '@/components/departments/busca-de-departamento';
import { DepartmentCards, type SelectableDepartment } from './department-cards';
import type { PendenciasDoCartao } from './resumo-do-cartao';

const FOOTER_ACTION =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** O que dizer, e o que oferecer, a quem não tem departamento onde entrar. */
const SEM_DEPARTAMENTO = {
  NENHUM_NO_SISTEMA: {
    texto:
      'O sistema ainda não tem departamentos ativos. Cadastre ou reative um em Configurações para começar a trabalhar.',
    configuracoes: '/admin/departamentos',
  },
  SO_CONFIGURACOES: {
    texto:
      'Você não tem perfil em nenhum departamento ativo. Para trabalhar com documentos, peça acesso a um administrador. As Configurações que cabem a você continuam abertas.',
    configuracoes: '/configuracoes',
  },
  PEDIR_ACESSO: {
    texto: 'Você não está vinculado a nenhum departamento ativo. Peça acesso a um administrador.',
    configuracoes: null,
  },
} as const;

export type SemDepartamento = keyof typeof SEM_DEPARTAMENTO;

interface DepartmentSelectorClientProps {
  /** Nulo quando a API não respondeu. */
  readonly departamentos: readonly SelectableDepartment[] | null;
  /** Vale quando a lista está vazia. */
  readonly semDepartamento: SemDepartamento;
  /** O nome do departamento em que a pessoa trabalhava e já não pode trabalhar. */
  readonly perdido?: string;
  readonly name: string;
}

/**
 * O que cada cartão diz das pendências. Os cartões não esperam por elas; se a contagem trouxer outros
 * departamentos, o alcance da pessoa mudou com a tela aberta, e a lista é pedida de novo.
 */
function usePendenciasDosCartoes(
  departamentos: readonly SelectableDepartment[] | null,
  atualizar: () => void,
): (departamentoId: string) => PendenciasDoCartao {
  const { data, isError, isFetchedAfterMount } = usePendencias((departamentos?.length ?? 0) > 0);
  // O que ficou de uma visita anterior, ou de antes de uma falha, já não vale.
  const linhas = isError || !isFetchedAfterMount ? undefined : data;

  const ids = (lista: readonly string[]) => [...lista].sort().join();
  const contados = linhas && ids(linhas.map(({ departamentoId }) => departamentoId));
  const mostrados = ids(departamentos?.map(({ id }) => id) ?? []);
  const mudou = contados !== undefined && contados !== mostrados;
  useEffect(() => {
    if (mudou) atualizar();
    // Uma vez a cada mudança, e não a cada desenho da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mudou, contados]);

  return (departamentoId) =>
    linhas?.find((linha) => linha.departamentoId === departamentoId) ?? (isError || linhas ? 'indisponivel' : 'contando');
}

export function DepartmentSelectorClient({
  departamentos,
  semDepartamento,
  perdido,
  name,
}: DepartmentSelectorClientProps) {
  const router = useRouter();
  const { update } = useSession();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const pendencias = usePendenciasDosCartoes(departamentos, () => router.refresh());

  const { texto, configuracoes } = SEM_DEPARTAMENTO[semDepartamento];
  const firstName = name?.trim().split(' ')[0] || 'usuário';

  async function handleSelectDepartment(departamento: SessionDepartment) {
    if (pendingId !== null) return;
    setPendingId(departamento.id);
    try {
      const session = await update({ selectedDepartmentId: departamento.id });
      if (session?.user?.departamentoAtivo?.id !== departamento.id) {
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

      <main
        className={cn(
          'relative z-10 flex flex-1 flex-col items-center px-6 py-10 sm:px-10 sm:py-16',
          // Com busca, a lista encolhe ao digitar: centralizada, o campo sairia do lugar.
          (departamentos?.length ?? 0) <= MAX_WITHOUT_SEARCH && 'justify-center',
        )}
      >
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
            {departamentos && (
              <p className="text-lg text-muted-foreground">
                {departamentos.length > 0
                  ? 'Em qual departamento você vai trabalhar agora?'
                  : 'Não há departamento disponível para você'}
              </p>
            )}
          </div>

          {perdido && (
            <div
              role="alert"
              className="mx-auto mb-8 flex max-w-2xl items-start gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"
            >
              <CircleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
              <p>
                Você não pode mais trabalhar em <strong>{perdido}</strong>: o departamento foi desativado ou o seu
                acesso a ele mudou.{departamentos && departamentos.length > 0 && ' Escolha outro para continuar.'}
              </p>
            </div>
          )}

          {/* Cartões, ou por que não há nenhum */}
          {departamentos === null ? (
            <FalhaNoPerfil onRetry={() => router.refresh()} />
          ) : departamentos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border bg-surface/50 px-6 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-background text-muted-foreground">
                <FolderX className="h-7 w-7" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  Nenhum departamento disponível
                </h2>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  {texto}
                </p>
              </div>
            </div>
          ) : (
            <DepartmentCards
              departamentos={departamentos}
              pendingId={pendingId}
              pendenciasDe={pendencias}
              onSelect={(departamento) => void handleSelectDepartment(departamento)}
            />
          )}
        </div>
      </main>

      <div className="relative z-10 flex flex-wrap justify-end gap-2 px-6 pb-6 sm:px-10">
        {departamentos?.length === 0 && configuracoes && (
          <Link href={configuracoes} className={FOOTER_ACTION}>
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
