import { FILTRO_VALIDADE } from '@ged/types';
import type { DocumentosIndicadoresDto } from '@/types';
import { CONFIDENCIAIS, useExplorerParams, type ExplorerParams } from '@/hooks/use-explorer-params';
import { StatFilters } from '@/components/ui/stat-filters';

interface Props {
  /** `undefined` enquanto os totais dos filtros atuais não chegam. */
  readonly totais: DocumentosIndicadoresDto | undefined;
  readonly isError: boolean;
  /** Há busca ou filtro ligado. */
  readonly isFiltered: boolean;
}

/**
 * Total, Válidos, Vencidos e Confidenciais, sobre todas as páginas. Cada número é o total da
 * lista que o link abre: a busca e os demais filtros ficam, e só muda o do próprio indicador.
 */
export function DocumentsIndicadores({ totais, isError, isFiltered }: Props) {
  const { params, hrefFor } = useExplorerParams();
  const porValidade = (validade: ExplorerParams['validade']) => ({
    href: hrefFor({ validade: params.validade === validade ? undefined : validade, page: undefined }),
    isActive: params.validade === validade,
  });
  const soConfidenciais = params.conf === CONFIDENCIAIS;

  return (
    <StatFilters
      label="Indicadores dos documentos"
      isError={isError}
      note={
        isFiltered &&
        'Cada total é o número de documentos que a lista mostra ao escolhê-lo, com a busca e os demais filtros mantidos.'
      }
      items={[
        { label: 'Total', value: totais?.total, hint: 'Válidos e vencidos', ...porValidade('') },
        {
          label: 'Válidos',
          value: totais?.validos,
          hint: 'No prazo ou sem validade',
          tone: 'success',
          ...porValidade(FILTRO_VALIDADE.VALIDOS),
        },
        {
          label: 'Vencidos',
          value: totais?.vencidos,
          hint: 'Validade expirada',
          tone: 'danger',
          ...porValidade(FILTRO_VALIDADE.VENCIDOS),
        },
        {
          label: 'Confidenciais',
          value: totais?.confidenciais,
          hint: 'Restritos e sigilosos',
          tone: 'warning',
          href: hrefFor({ conf: soConfidenciais ? undefined : CONFIDENCIAIS, page: undefined }),
          isActive: soConfidenciais,
        },
      ]}
    />
  );
}
