'use client';

import { useState } from 'react';
import type { ClasseDto } from '@/types';
import { useTemporalidades } from '@/hooks/use-classes';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { TemporalidadeHistorico } from './temporalidade-historico';
import { PublicarTemporalidadeDialog } from './publicar-temporalidade-dialog';
import { BUTTON_PRIMARY_CLASS } from './form-styles';

interface Props {
  readonly classe: ClasseDto;
}

export function TemporalidadePanel({ classe }: Props) {
  const [publicando, setPublicando] = useState(false);
  // Só busca histórico de folha: Classe com filhas não tem Temporalidade.
  const { data: versoes, isLoading, isError } = useTemporalidades(classe.folha ? classe.id : null);

  if (!classe.folha) {
    return (
      <p className="text-sm text-muted-foreground">
        Esta Classe tem Classes filhas. Só Classe folha tem Temporalidade.
      </p>
    );
  }

  return (
    <section aria-labelledby="temporalidade-titulo">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 id="temporalidade-titulo" className="font-semibold text-foreground">
          Temporalidade
        </h3>
        <button type="button" onClick={() => setPublicando(true)} className={BUTTON_PRIMARY_CLASS}>
          Publicar nova versão
        </button>
      </div>
      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-danger">Não foi possível carregar o histórico.</p>}
      {versoes && versoes.length === 0 && (
        <EmptyState title="Nenhuma Temporalidade publicada para esta Classe." />
      )}
      {versoes && versoes.length > 0 && <TemporalidadeHistorico versoes={versoes} />}
      {publicando && (
        <PublicarTemporalidadeDialog classe={classe} onClose={() => setPublicando(false)} />
      )}
    </section>
  );
}
