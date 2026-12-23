import { COPYRIGHT_NOTICE } from '@ged/types';

interface PortalFooterProps {
  readonly footerMessage: string;
}

export function PortalFooter({ footerMessage }: PortalFooterProps) {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <p className="break-words text-foreground">{footerMessage}</p>
        <p className="mt-3 text-xs">{COPYRIGHT_NOTICE}</p>
      </div>
    </footer>
  );
}
