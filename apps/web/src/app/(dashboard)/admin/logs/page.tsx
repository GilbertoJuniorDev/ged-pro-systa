import type { Metadata } from 'next';
import { ErrorAlertEmailForm } from './_components/error-alert-email-form';
import { ErrorLogTable } from '@/components/admin/error-logs/error-log-table';

export const metadata: Metadata = {
  title: 'Logs de erro',
};

export default function AdminErrorLogsPage() {
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">
          Logs de erro
        </h2>
        <p className="text-muted-foreground">
          Erros do backend (API) e do frontend (web) capturados nos últimos 30
          dias.
        </p>
      </div>
      <ErrorAlertEmailForm />
      <ErrorLogTable />
    </main>
  );
}
