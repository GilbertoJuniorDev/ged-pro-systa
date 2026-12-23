'use client';

import { useId, useMemo, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { ROLE } from '@ged/types';
import type { PermissionDto } from '@/types';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useModules } from '@/hooks/use-modules';
import { usePermissionsManagement } from '@/hooks/use-permission-management';
import { Checkbox } from '@/components/ui/checkbox';
import { permissionLabel } from '@/lib/permission-labels';
import { cn } from '@/lib/utils';
import { ModuloIcone } from './modulo-icone';

interface Props {
  readonly selected: ReadonlySet<string>;
  readonly onToggle: (permissaoId: string, checked: boolean) => void;
  /** Com ele, cada módulo ganha a caixa "Todos". */
  readonly onToggleAll?: (permissaoIds: readonly string[], checked: boolean) => void;
  /** Permissão sendo gravada: enquanto isso, nenhuma outra pode mudar. */
  readonly pendingId?: string | null;
  readonly className?: string;
}

/** Todas as permissões, agrupadas por módulo, com nomes legíveis e nos termos do Modo de uso. */
export function PermissoesPorModulo({ selected, onToggle, onToggleAll, pendingId = null, className }: Props) {
  const { data: session } = useSession();
  const modulos = useModules();
  const permissoes = usePermissionsManagement();

  const grupos = useMemo(() => {
    const doModulo = (id: string | null) => (permissoes.data ?? []).filter((p) => (p.moduloId ?? null) === id);
    const semModulo = doModulo(null);
    return [
      ...(modulos.data ?? [])
        .filter((m) => m.isActive)
        .sort((a, b) => a.ordem - b.ordem)
        .map((m) => ({ id: m.id, nome: m.nome, icone: m.icone, permissoes: doModulo(m.id) })),
      ...(semModulo.length > 0 ? [{ id: 'sem-modulo', nome: 'Sem módulo', icone: null, permissoes: semModulo }] : []),
    ];
  }, [modulos.data, permissoes.data]);

  if (modulos.isError || permissoes.isError) {
    // A API só entrega os módulos e a lista de permissões ao Super Admin.
    return session?.user?.role === ROLE.SUPER_ADMIN ? (
      <p role="alert" className="text-sm text-danger">
        Não foi possível carregar as permissões.
      </p>
    ) : (
      <p className="text-sm text-muted-foreground">Só o Super Admin vê e altera as permissões.</p>
    );
  }
  if (modulos.isLoading || permissoes.isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando permissões…</p>;
  }
  if (grupos.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhuma permissão cadastrada.</p>;
  }

  return (
    <div className={cn('grid grid-cols-1 gap-3', className)}>
      {grupos.map((grupo) => {
        const ids = grupo.permissoes.map((p) => p.id);
        const marcadas = ids.filter((id) => selected.has(id)).length;
        return (
          <Grupo
            key={grupo.id}
            nome={grupo.nome}
            icone={grupo.icone}
            acao={
              onToggleAll &&
              ids.length > 0 && (
                <label className="group flex min-h-11 cursor-pointer items-center gap-2 select-none">
                  <Checkbox
                    checked={marcadas === ids.length}
                    indeterminate={marcadas > 0 && marcadas < ids.length}
                    onChange={(e) => onToggleAll(ids, e.target.checked)}
                  />
                  <span className="text-xs text-muted-foreground">Todos</span>
                </label>
              )
            }
          >
            {grupo.permissoes.length === 0 && (
              <p className="text-xs text-muted-foreground italic">Nenhuma permissão cadastrada neste módulo.</p>
            )}
            {grupo.permissoes.map((permissao) => (
              <Opcao
                key={permissao.id}
                permissao={permissao}
                checked={selected.has(permissao.id)}
                disabled={pendingId !== null}
                onChange={(checked) => onToggle(permissao.id, checked)}
              />
            ))}
          </Grupo>
        );
      })}
    </div>
  );
}

interface GrupoProps {
  readonly nome: string;
  readonly icone: string | null;
  readonly acao: ReactNode;
  readonly children: ReactNode;
}

function Grupo({ nome, icone, acao, children }: GrupoProps) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="overflow-hidden rounded-control border border-border bg-foreground/5">
      <div className="flex min-h-11 items-center gap-3 border-b border-border bg-background px-4">
        <ModuloIcone icone={icone} />
        <span id={id} className="flex-1 text-sm font-medium text-foreground">
          {nome}
        </span>
        {acao}
      </div>
      <div className="px-4 py-1.5">{children}</div>
    </div>
  );
}

interface OpcaoProps {
  readonly permissao: PermissionDto;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (checked: boolean) => void;
}

function Opcao({ permissao, checked, disabled, onChange }: OpcaoProps) {
  const { modoUso } = useModoUso();
  const { label, description } = permissionLabel(permissao.nome, permissao.descricao, modoUso);
  return (
    <label className={cn('group flex min-h-11 items-start gap-3 py-1.5', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
      <Checkbox className="mt-0.5" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block text-sm leading-tight text-foreground">{label}</span>
        <span className="mt-0.5 block text-xs leading-tight text-muted-foreground"> {description}</span>
      </span>
    </label>
  );
}
