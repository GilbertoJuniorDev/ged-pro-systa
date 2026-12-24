'use client';

import { MODO_USO, type ModoUso } from '@ged/types';
import { usePublicModoUso } from '@/hooks/use-public-modo-uso';

const LABELS: Readonly<Partial<Record<string, string>>> = {
  [MODO_USO.RED]: 'Repositório de Documentos',
  [MODO_USO.GED]: 'Gestão Documental',
} satisfies Record<ModoUso, string>;

/** Selo do Modo de uso. O espaço dele é reservado: chegar depois, ou nunca, não move a tela. */
export function ModoUsoBadge() {
  const modoUso = usePublicModoUso();
  const label = modoUso && LABELS[modoUso];

  return (
    <div className="min-h-8">
      {label && (
        <span className="inline-flex min-h-8 animate-fade-in items-center rounded-pill border border-current px-4 text-sm font-medium">
          {label}
        </span>
      )}
    </div>
  );
}
