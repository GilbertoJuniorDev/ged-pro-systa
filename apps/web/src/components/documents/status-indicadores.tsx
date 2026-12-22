import { ARQUIVO_STATUS } from '@ged/types';
import { CONFIDENCIAIS, useExplorerParams, type ExplorerParams } from '@/hooks/use-explorer-params';
import { StatFilters, type StatFilter } from '@/components/ui/stat-filters';

interface Totais {
  readonly total: number;
  readonly abertos: number;
  readonly encerrados: number;
  readonly confidenciais?: number;
}

interface Props {
  /** O que a lista mostra: "arquivos" ou "dossiês". */
  readonly itens: string;
  /** `undefined` enquanto os totais dos filtros atuais não chegam. */
  readonly totais: Totais | undefined;
  readonly comConfidenciais?: boolean;
  readonly isError: boolean;
  /** Há busca ou filtro ligado. */
  readonly isFiltered: boolean;
}

/**
 * Total, Abertos, Encerrados e, em Arquivos, Confidenciais, sobre todas as páginas. Cada número é
 * o total da lista que o link abre: a busca e os demais filtros ficam.
 */
export function StatusIndicadores({ itens, totais, comConfidenciais = false, isError, isFiltered }: Props) {
  const { params, hrefFor } = useExplorerParams();
  const porStatus = (status: ExplorerParams['status']) => ({
    href: hrefFor({ status: params.status === status ? undefined : status, page: undefined }),
    isActive: params.status === status,
  });
  const soConfidenciais = params.conf === CONFIDENCIAIS;
  const confidenciais: StatFilter = {
    label: 'Confidenciais',
    value: totais?.confidenciais,
    hint: 'Restritos e sigilosos',
    tone: 'warning',
    href: hrefFor({ conf: soConfidenciais ? undefined : CONFIDENCIAIS, page: undefined }),
    isActive: soConfidenciais,
  };

  return (
    <StatFilters
      label={`Indicadores dos ${itens}`}
      isError={isError}
      note={
        isFiltered &&
        `Cada total é o número de ${itens} que a lista mostra ao escolhê-lo, com a busca e os demais filtros mantidos.`
      }
      items={[
        { label: 'Total', value: totais?.total, hint: 'Abertos e encerrados', ...porStatus('') },
        {
          label: 'Abertos',
          value: totais?.abertos,
          hint: 'Em uso',
          tone: 'success',
          ...porStatus(ARQUIVO_STATUS.ABERTO),
        },
        {
          label: 'Encerrados',
          value: totais?.encerrados,
          hint: 'Já encerrados',
          ...porStatus(ARQUIVO_STATUS.ENCERRADO),
        },
        ...(comConfidenciais ? [confidenciais] : []),
      ]}
    />
  );
}
