import type { NivelAcesso } from '@/types';

export const NIVEL_ACESSO_LABEL: Readonly<Record<NivelAcesso, string>> = {
  PUBLICO: 'Público',
  RESTRITO: 'Restrito',
  SIGILOSO: 'Sigiloso',
};

const CLS: Readonly<Record<NivelAcesso, string>> = {
  PUBLICO: 'bg-foreground/5 text-muted-foreground',
  RESTRITO: 'ring-1 ring-inset ring-warning/40 text-warning',
  SIGILOSO: 'ring-1 ring-inset ring-danger/40 text-danger',
};

export function NivelAcessoBadge({ nivel }: { readonly nivel: NivelAcesso }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${CLS[nivel]}`}>
      {NIVEL_ACESSO_LABEL[nivel]}
    </span>
  );
}
