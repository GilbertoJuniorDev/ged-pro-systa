'use client';

import { Spinner } from '@/components/ui/spinner';
import { useComissao } from '@/hooks/use-comissao';
import { ComissaoForm } from './comissao-form';
import { DirtyForms } from './dirty-forms';

/** Aba Comissão de avaliação: quem avalia e a regra do Edital. Só no GED. */
export function ComissaoSection() {
  const { data: configuracao, isError } = useComissao();

  if (!configuracao) {
    return isError ? (
      <p className="py-4 text-sm text-danger">
        Não foi possível carregar a Comissão de avaliação. Recarregue a página para tentar de novo.
      </p>
    ) : (
      <div className="flex items-center justify-center py-12">
        <Spinner />
      </div>
    );
  }

  return (
    <DirtyForms>
      <ComissaoForm configuracao={configuracao} />
    </DirtyForms>
  );
}
