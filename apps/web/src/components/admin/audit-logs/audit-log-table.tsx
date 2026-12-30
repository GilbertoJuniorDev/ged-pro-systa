'use client';

import { useState, type ReactNode } from 'react';
import { ClipboardList, Lock } from 'lucide-react';
import type { AuditLogDto } from '@/types';
import type { AuditLogFilters as Filters } from '@/hooks/use-audit-logs';
import { useAuditLogs } from '@/hooks/use-audit-logs';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { quantos } from '@/lib/quantos';
import { separarAlteracoes } from './audit-changes';
import { AuditLogDialog, ITEM_SIGILOSO } from './audit-log-dialog';
import { AuditLogFilters } from './audit-log-filters';
import { acaoLabel, itemLabel } from './audit-vocabulary';

const PRIMEIRA_PAGINA = { page: 1, limit: 20 } as const;

function resumoDasAlteracoes(log: AuditLogDto): string {
  if (log.itemSigiloso) return 'Ocultas';
  if (log.dadosAnteriores === null && log.dadosNovos === null) return '—';
  const total = separarAlteracoes(log).alterados.length;
  return total === 0 ? 'Nenhuma' : quantos(total, 'campo', 'campos');
}

/** De um usuário, o nome; dos demais, o ID. */
function item(log: AuditLogDto): ReactNode {
  if (!log.itemSigiloso) return log.pessoaNome ?? log.entidadeId ?? '—';
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-foreground md:whitespace-nowrap">
      <Lock className="size-3.5 shrink-0" aria-hidden="true" />
      {ITEM_SIGILOSO}
    </span>
  );
}

export function AuditLogTable() {
  const [filters, setFilters] = useState<Filters>(PRIMEIRA_PAGINA);
  const [selectedLog, setSelectedLog] = useState<AuditLogDto | null>(null);
  const { data, isError } = useAuditLogs(filters);

  return (
    <div className="space-y-4">
      <AuditLogFilters onChange={(novos) => setFilters({ ...PRIMEIRA_PAGINA, ...novos })} />

      <ListTable
        label="Registros de auditoria"
        columns={[
          {
            header: 'Data',
            cell: (log) => (
              <>
                {new Date(log.createdAt).toLocaleString('pt-BR')}
                <span className="sr-only">
                  , {acaoLabel(log.acao)}
                  {log.itemSigiloso && ', item sigiloso'}
                </span>
              </>
            ),
            className: 'md:whitespace-nowrap',
          },
          { header: 'Ação', cell: (log) => acaoLabel(log.acao), className: 'text-foreground md:min-w-40' },
          { header: 'Tipo de item', cell: (log) => (log.entidade ? itemLabel(log.entidade) : '—') },
          { header: 'Item', cell: item, className: 'text-xs' },
          { header: 'Feito por', cell: (log) => log.usuarioNome ?? log.usuarioId ?? '—', className: 'text-xs' },
          { header: 'IP', cell: (log) => log.ipCliente ?? '—', className: 'text-xs' },
          { header: 'Alterações', cell: resumoDasAlteracoes, className: 'md:whitespace-nowrap' },
        ]}
        rows={data?.data}
        rowKey={(log) => log.id}
        rowLabel={(log) => acaoLabel(log.acao)}
        error={isError && 'Erro ao carregar os registros.'}
        empty={{
          icon: <ClipboardList className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum registro encontrado.',
        }}
        onRowOpen={setSelectedLog}
      />

      {data && (
        <Pagination
          total={data.total}
          page={data.page ?? 1}
          limit={data.limit ?? 20}
          onPageChange={(page) => setFilters((prev) => ({ ...prev, page }))}
          itemLabel={['registro', 'registros']}
        />
      )}

      {selectedLog && <AuditLogDialog log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}
