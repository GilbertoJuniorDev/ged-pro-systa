import type { Metadata } from 'next';
import { AuditLogTable } from '@/components/admin/audit-logs/audit-log-table';

export const metadata: Metadata = {
  title: 'Auditoria',
};

export default function AdminAuditLogsPage() {
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground">Auditoria</h1>
        <p className="text-muted-foreground">O que foi feito no sistema, por quem e quando.</p>
      </div>
      <AuditLogTable />
    </main>
  );
}
