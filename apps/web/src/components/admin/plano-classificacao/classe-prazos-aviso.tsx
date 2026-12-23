import type { MouseEvent } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ClasseDto } from '@/types';

interface Props {
  readonly classe: ClasseDto;
  readonly onClick?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
}

/** No GED: onde ficam os prazos desta Classe. O único lugar em que se editam é a Tabela. */
export function ClassePrazosAviso({ classe, onClick }: Props) {
  const href = `/documents/temporalidade?classe=${classe.id}`;
  return (
    <div className="rounded-control border border-border p-3 text-sm">
      <p className="text-muted-foreground">
        {classe.folha
          ? 'Os prazos e a Destinação desta Classe ficam na Tabela de Temporalidade.'
          : 'Esta Classe tem Classes filhas: os prazos ficam nas filhas.'}
      </p>
      <Link
        href={href}
        onClick={(event) => onClick?.(event, href)}
        className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Abrir a Tabela de Temporalidade
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
