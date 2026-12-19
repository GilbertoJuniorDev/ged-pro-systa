'use client';

import { Receipt } from 'lucide-react';
import { ListTable } from '@/components/ui/list-table';
import { useSubscriptionPayments } from '@/hooks/use-subscription';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString('pt-BR');
}

export function PaymentHistory() {
  const { data: payments, isError } = useSubscriptionPayments();

  return (
    <section className="max-w-3xl">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Histórico de Pagamentos
      </h3>
      <ListTable
        label="Histórico de Pagamentos"
        columns={[
          { header: 'Data do Pagamento', cell: (p) => formatDate(p.paidAt) },
          { header: 'Valor', cell: (p) => BRL.format(Number(p.valor)), className: 'text-success' },
          { header: 'Próx. Vencimento', cell: (p) => formatDate(p.nextBillingDate) },
          { header: 'Obs.', cell: (p) => p.notes ?? '—', className: 'md:max-w-xs md:truncate' },
        ]}
        rows={payments}
        rowKey={(p) => p.id}
        rowLabel={(p) => formatDate(p.paidAt)}
        error={isError && 'Erro ao carregar os pagamentos.'}
        empty={{
          icon: <Receipt className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: 'Nenhum pagamento registrado ainda.',
        }}
      />
    </section>
  );
}
