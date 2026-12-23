'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useModoUso } from '@/hooks/use-modo-uso';
import { EmptyState } from '@/components/ui/empty-state';

interface Props {
  readonly children: ReactNode;
}

/**
 * Página de gestão documental (Tabela de Temporalidade, Transferências, Classificar documentos,
 * Exclusões pendentes): no RED a página não é montada — nada é carregado da API, que
 * recusaria no RED — e o usuário vê por quê.
 */
export function SomenteGed({ children }: Props) {
  const { isRed } = useModoUso();
  if (!isRed) return <>{children}</>;
  return (
    <EmptyState
      title="Disponível apenas no modo GED"
      suggestions={[
        'Esta tela faz parte da gestão documental (Classe, Fase e prazos de guarda).',
        'A instância está no modo RED; o administrador pode trocar o modo em Empresa e modo de uso.',
      ]}
      action={
        <Link href="/documents" className="inline-flex items-center text-sm text-primary hover:underline pointer-coarse:min-h-11">
          Ir para o Acervo
        </Link>
      }
    />
  );
}
