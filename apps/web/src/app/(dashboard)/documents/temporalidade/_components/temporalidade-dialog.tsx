'use client';

import type { ClasseDto } from '@/types';
import { useTemporalidades } from '@/hooks/use-classes';
import { rotuloClasse } from '@/lib/classes';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Spinner } from '@/components/ui/spinner';
import { ClasseSelos } from '@/components/admin/plano-classificacao/classe-selos';
import { BUTTON_PRIMARY_CLASS } from '@/components/admin/plano-classificacao/form-styles';
import { TemporalidadeHistorico } from '@/components/admin/plano-classificacao/temporalidade-historico';

interface Props {
  readonly classe: ClasseDto;
  readonly onClose: () => void;
  /** Ausente para quem não pode publicar. */
  readonly onEditar?: () => void;
}

/** As versões da Temporalidade de uma Classe, só para leitura: mudar é publicar outra. */
export function TemporalidadeDialog({ classe, onClose, onEditar }: Props) {
  // Classe com filhas não tem Temporalidade: nada a buscar.
  const { data: versoes, isLoading, isError } = useTemporalidades(classe.folha ? classe.id : null);

  return (
    <Dialog title={rotuloClasse(classe)} description="Versões da Temporalidade" size="lg" onClose={onClose}>
      <ClasseSelos classe={classe} />
      {!classe.folha && (
        <p className="text-sm text-muted-foreground">Esta Classe tem Classes filhas: os prazos ficam nas filhas.</p>
      )}
      {classe.folha && onEditar && (
        <button type="button" onClick={onEditar} className={`${BUTTON_PRIMARY_CLASS} min-h-11`}>
          {versoes && versoes.length === 0 ? 'Definir prazos' : 'Editar prazos'}
        </button>
      )}
      {isLoading && <Spinner />}
      {isError && <p role="alert" className="text-sm text-danger">Não foi possível carregar o histórico.</p>}
      {versoes && versoes.length === 0 && <EmptyState title="Nenhuma Temporalidade publicada para esta Classe." />}
      {versoes && versoes.length > 0 && <TemporalidadeHistorico versoes={versoes} />}
    </Dialog>
  );
}
