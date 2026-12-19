import { Building2 } from 'lucide-react';

/** Ícone neutro do departamento. O ícone e a cor de cada um entram aqui (#57). */
export function DepartmentIcon() {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
      <Building2 className="size-5" aria-hidden="true" />
    </span>
  );
}
