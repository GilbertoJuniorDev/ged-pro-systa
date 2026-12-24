'use client';

import { useState } from 'react';
import { Bug } from 'lucide-react';
import {
  useErrorLogs,
  type ErrorLogDto,
  type ErrorLogFilters,
  type ErrorLogLevel,
  type ErrorLogSource,
} from '@/hooks/use-error-logs';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { ErrorLogDetail, SOURCE_LABELS } from './error-log-detail';

interface Props {
  initialFilters?: ErrorLogFilters;
}

const LEVEL_COLORS: Record<ErrorLogLevel, string> = {
  warn: 'bg-surface text-warning border-warning/30',
  error: 'bg-danger/10 text-danger border-danger/30',
  fatal: 'bg-primary-soft text-primary border-primary/40',
};

const SOURCE_OPTIONS: readonly ComboboxOption[] = [
  { value: '', label: 'Todas as origens' },
  { value: 'api', label: 'API' },
  { value: 'web-client', label: 'Web (browser)' },
  { value: 'web-server', label: 'Web (SSR)' },
];

const LEVEL_OPTIONS: readonly ComboboxOption[] = [
  { value: '', label: 'Todos os níveis' },
  { value: 'warn', label: 'Warn' },
  { value: 'error', label: 'Error' },
  { value: 'fatal', label: 'Fatal' },
];

interface FormState {
  source: string;
  level: string;
  search: string;
  dateFrom: string;
  dateTo: string;
}

const EMPTY_FORM: FormState = {
  source: '',
  level: '',
  search: '',
  dateFrom: '',
  dateTo: '',
};

export function ErrorLogTable({ initialFilters }: Props) {
  const [filters, setFilters] = useState<ErrorLogFilters>({
    page: 1,
    limit: 20,
    ...initialFilters,
  });
  const [form, setForm] = useState<FormState>({
    source: initialFilters?.source ?? '',
    level: initialFilters?.level ?? '',
    search: initialFilters?.search ?? '',
    dateFrom: initialFilters?.dateFrom ?? '',
    dateTo: initialFilters?.dateTo ?? '',
  });
  const [selected, setSelected] = useState<ErrorLogDto | null>(null);

  const { data, isError } = useErrorLogs(filters);

  function handleFilter(e: React.FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    setFilters({
      page: 1,
      limit: 20,
      source: (form.source as ErrorLogSource) || undefined,
      level: (form.level as ErrorLogLevel) || undefined,
      search: form.search || undefined,
      dateFrom: form.dateFrom || undefined,
      dateTo: form.dateTo || undefined,
    });
  }

  function handleClear(): void {
    setForm(EMPTY_FORM);
    setFilters({ page: 1, limit: 20 });
  }

  function goToPage(page: number): void {
    setFilters((prev) => ({ ...prev, page }));
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleFilter}
        className="flex flex-wrap gap-3 rounded-xl border border-border bg-surface p-4"
      >
        <Combobox
          value={form.source}
          onValueChange={(value) => setForm((f) => ({ ...f, source: value }))}
          options={SOURCE_OPTIONS}
          placeholder="Todas as origens"
          className="w-48"
        />
        <Combobox
          value={form.level}
          onValueChange={(value) => setForm((f) => ({ ...f, level: value }))}
          options={LEVEL_OPTIONS}
          placeholder="Todos os níveis"
          className="w-40"
        />
        <input
          name="search"
          placeholder="Buscar mensagem"
          aria-label="Buscar mensagem"
          value={form.search}
          onChange={(e) => setForm((f) => ({ ...f, search: e.target.value }))}
          className="w-64 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
        <DatePicker
          value={form.dateFrom}
          onChange={(value) => setForm((f) => ({ ...f, dateFrom: value }))}
          placeholder="Data inicial"
          className="w-44"
        />
        <DatePicker
          value={form.dateTo}
          onChange={(value) => setForm((f) => ({ ...f, dateTo: value }))}
          placeholder="Data final"
          className="w-44"
        />
        <button
          type="submit"
          className="rounded-pill bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          Filtrar
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          Limpar
        </button>
      </form>

      <ListTable
        label="Erros registrados"
        columns={[
          {
            header: 'Data',
            cell: (log) => new Date(log.createdAt).toLocaleString('pt-BR'),
            className: 'md:whitespace-nowrap',
          },
          { header: 'Origem', cell: (log) => SOURCE_LABELS[log.source] },
          {
            header: 'Nível',
            cell: (log) => (
              <span
                className={`inline-block rounded border px-2 py-0.5 font-mono text-xs uppercase ${LEVEL_COLORS[log.level]}`}
              >
                {log.level}
              </span>
            ),
          },
          { header: 'Status', cell: (log) => log.statusCode ?? '—', className: 'font-mono text-xs' },
          { header: 'Mensagem', cell: (log) => log.message, className: 'md:max-w-60 md:truncate 2xl:max-w-md' },
          { header: 'Usuário', cell: (log) => log.userEmail ?? log.userId ?? '—', className: 'text-xs' },
        ]}
        rows={data?.data}
        rowKey={(log) => log.id}
        rowLabel={(log) => log.message}
        error={isError && 'Erro ao carregar logs.'}
        empty={{
          icon: <Bug className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum log encontrado.',
        }}
        actions={(log) => [{ label: 'Detalhes', onSelect: () => setSelected(log) }]}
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

      {selected && (
        <ErrorLogDetail log={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
