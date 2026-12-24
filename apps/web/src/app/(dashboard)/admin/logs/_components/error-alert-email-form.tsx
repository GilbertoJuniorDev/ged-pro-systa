'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useSystemSetting, useUpdateSystemSetting } from '@/hooks/use-system-settings';

/** E-mail que recebe os alertas de erro crítico; em branco, ninguém recebe. */
export function ErrorAlertEmailForm() {
  const { data: setting, isLoading } = useSystemSetting('error_alert_email');
  const update = useUpdateSystemSetting('error_alert_email');
  const [email, setEmail] = useState('');
  const isBusy = isLoading || update.isPending;

  useEffect(() => {
    if (setting !== undefined) setEmail(setting.value ?? '');
  }, [setting]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    update.mutate(trimmed === '' ? null : trimmed);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-6 max-w-2xl rounded-card border border-border bg-surface p-5 shadow-sm"
    >
      <label htmlFor="error-alert-email" className="block text-sm font-medium text-foreground">
        E-mail para alertas críticos
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input
          id="error-alert-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={isBusy}
          placeholder="admin@empresa.com"
          aria-describedby="error-alert-email-hint"
          className="min-h-11 min-w-0 flex-1 rounded-control border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isBusy}
          className="min-h-11 cursor-pointer rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {update.isPending ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
      <p id="error-alert-email-hint" className="mt-2 text-xs text-muted-foreground">
        Deixe em branco para desabilitar os alertas por e-mail.
      </p>
    </form>
  );
}
