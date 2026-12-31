import type { ItemGestaoDto } from '@ged/types';
import type { ListColumn } from '@/components/ui/list-table';
import { formatarDataCivil } from '@/lib/utils';
import { motivoDoImpedimento } from '../itens';
import { COLUNA_ITEM, DetalheDoItem, RegraAplicada, rotuloDaClasse } from '../item-da-gestao';
import { DecisaoRegistrada, QuemEQuando } from './decisao-registrada';

/** O que impede a escolha já sai na linha: aqui, só o que limita a decisão. */
const limite = (item: ItemGestaoDto) => item.impedimento === 'GUARDA_ITENS_SEM_ACESSO' && motivoDoImpedimento(item);

export const COLUNA_ITEM_A_AVALIAR: ListColumn<ItemGestaoDto> = {
  ...COLUNA_ITEM,
  note: (item) => (
    <span className="flex flex-col gap-0.5">
      <DetalheDoItem item={item} />
      {limite(item) && <span className="text-xs text-muted-foreground">{limite(item)}</span>}
    </span>
  ),
};

export const COLUNAS_DA_REGRA: readonly ListColumn<ItemGestaoDto>[] = [
  { header: 'Classe', cell: rotuloDaClasse },
  { header: 'Regra aplicada', cell: ({ regra }) => <RegraAplicada regra={regra} /> },
  {
    header: 'Prazo cumprido em',
    cell: ({ regra }) => (regra ? formatarDataCivil(regra.cumpridoEm) : '—'),
    className: 'whitespace-nowrap tabular-nums',
  },
];

export const COLUNA_ENVIO: ListColumn<ItemGestaoDto> = {
  header: 'Motivo do envio',
  cell: ({ envio }) => envio?.motivo ?? '—',
  note: ({ envio }) => envio && <QuemEQuando nome={envio.enviadoPorNome} instante={envio.enviadoEm} />,
  className: 'break-words md:max-w-xs',
};

export const COLUNA_DECISAO: ListColumn<ItemGestaoDto> = {
  header: 'Decisão',
  cell: ({ avaliacao }) => <DecisaoRegistrada avaliacao={avaliacao} />,
};
