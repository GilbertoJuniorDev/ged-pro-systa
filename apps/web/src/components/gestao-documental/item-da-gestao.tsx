import type { ItemGestaoDto } from '@ged/types';
import type { ListColumn } from '@/components/ui/list-table';
import { formatarDataCivil } from '@/lib/utils';
import { quantos } from '@/lib/quantos';
import { DESTINACAO_ROTULO } from './itens';

/** Abaixo do nome: o que é o item, o tamanho dele e onde está guardado. */
export function DetalheDoItem({ item }: { readonly item: ItemGestaoDto }) {
  const partes = [
    item.tipo === 'DOSSIE' ? `Dossiê · ${quantos(item.documentos, 'documento', 'documentos')}` : 'Documento avulso',
    item.numeroProtocolo,
    item.localizacao,
  ].filter(Boolean);
  return <span className="text-xs text-muted-foreground tabular-nums">{partes.join(' · ')}</span>;
}

export const COLUNA_ITEM: ListColumn<ItemGestaoDto> = {
  header: 'Item',
  cell: ({ nome }) => nome,
  note: (item) => <DetalheDoItem item={item} />,
};

/** Onde o item se abre no Acervo. */
export const enderecoDoItem = ({ tipo, id }: ItemGestaoDto): string =>
  tipo === 'DOSSIE' ? `/documents?dossie=${id}` : `/documents/${id}`;

/** A regra da Temporalidade que trouxe o item até aqui, para a decisão poder ser conferida. */
export function RegraAplicada({ regra }: Pick<ItemGestaoDto, 'regra'>) {
  if (!regra) return <>Sem prazo de guarda</>;
  return (
    <span className="block tabular-nums">
      {`Temporalidade v${regra.temporalidadeVersao} · início ${formatarDataCivil(regra.inicioContagem)}`}
      <span className="block text-xs">{`Destinação prevista: ${DESTINACAO_ROTULO[regra.destinacaoPrevista]}`}</span>
    </span>
  );
}

export const rotuloDaClasse = ({ regra }: Pick<ItemGestaoDto, 'regra'>): string =>
  regra ? `${regra.classeCodigo} — ${regra.classeNome}` : '—';
