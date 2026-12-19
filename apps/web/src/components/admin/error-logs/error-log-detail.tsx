'use client';

import type { ErrorLogDto, ErrorLogSource } from '@/hooks/use-error-logs';
import { Dialog } from '@/components/ui/dialog';

export const SOURCE_LABELS: Record<ErrorLogSource, string> = {
  api: 'API',
  'web-client': 'Web (browser)',
  'web-server': 'Web (SSR)',
};

interface DetailProps {
  readonly log: ErrorLogDto;
  readonly onClose: () => void;
}

export function ErrorLogDetail({ log, onClose }: DetailProps) {
  return (
    <Dialog
      size="lg"
      title={`${SOURCE_LABELS[log.source]} · ${log.level.toUpperCase()}`}
      description={new Date(log.createdAt).toLocaleString('pt-BR')}
      onClose={onClose}
    >
      <Field label="Mensagem">{log.message}</Field>
      {log.code && <Field label="Código">{log.code}</Field>}
      {log.statusCode !== null && (
        <Field label="Status HTTP">{log.statusCode}</Field>
      )}
      {log.method && log.url && (
        <Field label="Requisição">{`${log.method} ${log.url}`}</Field>
      )}
      {log.userEmail && <Field label="Usuário">{log.userEmail}</Field>}
      {log.userId && <Field label="User ID">{log.userId}</Field>}
      {log.requestId && <Field label="Request ID">{log.requestId}</Field>}
      {log.ip && <Field label="IP">{log.ip}</Field>}
      {log.userAgent && <Field label="User Agent">{log.userAgent}</Field>}
      {log.stack && (
        <Field label="Stack trace">
          <pre className="max-h-96 overflow-auto rounded bg-foreground/5 p-3 text-xs text-foreground">
            {log.stack}
          </pre>
        </Field>
      )}
      {log.context && Object.keys(log.context).length > 0 && (
        <Field label="Contexto">
          <pre className="max-h-64 overflow-auto rounded bg-foreground/5 p-3 text-xs text-foreground">
            {JSON.stringify(log.context, null, 2)}
          </pre>
        </Field>
      )}
    </Dialog>
  );
}

interface FieldProps {
  readonly label: string;
  readonly children: React.ReactNode;
}

function Field({ label, children }: FieldProps) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 break-words text-sm text-foreground">
        {children}
      </div>
    </div>
  );
}
