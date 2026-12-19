'use client';

import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import type { AuditLogDto } from '@/types';
import type { AuditLogFilters } from '@/hooks/use-audit-logs';
import { useAuditLogs } from '@/hooks/use-audit-logs';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { AuditLogDetailSheet } from './audit-log-detail-sheet';

interface Props {
  initialFilters?: AuditLogFilters;
}

export function AuditLogTable({ initialFilters }: Props) {
  const [filters, setFilters] = useState<AuditLogFilters>({
    page: 1,
    limit: 20,
    ...initialFilters,
  });
  const [selectedLog, setSelectedLog] = useState<AuditLogDto | null>(null);

  const { data, isError } = useAuditLogs(filters);

  function handleFilter(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFilters({
      page: 1,
      limit: 20,
      usuarioId: (fd.get('usuarioId') as string) || undefined,
      acao: (fd.get('acao') as string) || undefined,
      entidade: (fd.get('entidade') as string) || undefined,
    });
  }

  function goToPage(page: number) {
    setFilters((prev) => ({ ...prev, page }));
  }

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <form
        onSubmit={handleFilter}
        className="flex flex-wrap gap-3 bg-surface border border-border rounded-xl p-4"
      >
        <input
          name="usuarioId"
          placeholder="ID do usuário"
          defaultValue={filters.usuarioId ?? ''}
          className="rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring w-52"
        />
        <input
          name="acao"
          placeholder="Ação (ex: CREATE)"
          defaultValue={filters.acao ?? ''}
          className="rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring w-44"
        />
        <input
          name="entidade"
          placeholder="Entidade (ex: Document)"
          defaultValue={filters.entidade ?? ''}
          className="rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring w-48"
        />
        <button
          type="submit"
          className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors"
        >
          Filtrar
        </button>
        <button
          type="button"
          onClick={() => setFilters({ page: 1, limit: 20 })}
          className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Limpar
        </button>
      </form>

      <ListTable
        label="Registros de auditoria"
        columns={[
          {
            header: 'Data',
            cell: (log) => (
              <>
                {new Date(log.createdAt).toLocaleString('pt-BR')}
                <span className="sr-only">, {log.acao}</span>
              </>
            ),
            className: 'md:whitespace-nowrap',
          },
          {
            header: 'Ação',
            cell: (log) => (
              <span className="inline-block rounded bg-foreground/10 px-1.5 py-0.5 font-mono text-xs text-foreground">
                {log.acao}
              </span>
            ),
          },
          { header: 'Entidade', cell: (log) => log.entidade ?? '—', className: 'text-foreground' },
          { header: 'ID Entidade', cell: (log) => log.entidadeId ?? '—', className: 'font-mono text-xs' },
          { header: 'Usuário', cell: (log) => log.usuarioId ?? '—', className: 'font-mono text-xs' },
          { header: 'IP', cell: (log) => log.ipCliente ?? '—', className: 'text-xs' },
          {
            header: 'Dados',
            cell: (log) =>
              log.dadosAnteriores !== null || log.dadosNovos !== null ? (
                <span className="inline-flex items-center gap-1 rounded border border-warning/30 px-1.5 py-0.5 text-[10px] text-warning">
                  <ClipboardList className="size-2.5" aria-hidden="true" />
                  diff
                </span>
              ) : (
                '—'
              ),
          },
        ]}
        rows={data?.data}
        rowKey={(log) => log.id}
        rowLabel={(log) => log.acao}
        error={isError && 'Erro ao carregar logs.'}
        empty={{
          icon: <ClipboardList className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum log encontrado.',
        }}
        onRowOpen={setSelectedLog}
      />

      {data && (
        <Pagination
          total={data.total}
          page={data.page ?? 1}
          limit={data.limit ?? 20}
          onPageChange={goToPage}
          itemLabel={['registro', 'registros']}
        />
      )}

      {selectedLog && <AuditLogDetailSheet log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}
