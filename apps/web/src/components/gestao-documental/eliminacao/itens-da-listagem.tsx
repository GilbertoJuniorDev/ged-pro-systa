import type { ItemDaListagemDto } from '@ged/types';
import { ListTable } from '@/components/ui/list-table';
import { formatarDataCivil } from '@/lib/utils';
import { quantos } from '@/lib/quantos';
import { chaveDoItem } from '../itens';

/** Os itens como estavam na montagem: a lista continua igual depois da execução. */
export function ItensDaListagem({ itens }: { readonly itens: readonly ItemDaListagemDto[] }) {
  return (
    <ListTable
      label="Itens da Listagem"
      columns={[
        {
          header: 'Item',
          cell: ({ nome }) => nome,
          note: ({ tipo }) => (
            <span className="text-xs text-muted-foreground">{tipo === 'DOSSIE' ? 'Dossiê' : 'Documento avulso'}</span>
          ),
        },
        { header: 'Classe', cell: ({ classe }) => classe },
        {
          header: 'Datas-limite',
          cell: ({ dataInicial, dataFinal }) => `${formatarDataCivil(dataInicial)} a ${formatarDataCivil(dataFinal)}`,
          className: 'tabular-nums',
        },
        {
          header: 'Quantidade',
          cell: ({ documentos }) => quantos(documentos, 'documento', 'documentos'),
          className: 'tabular-nums',
        },
        { header: 'Suporte', cell: ({ temSuporteFisico }) => (temSuporteFisico ? 'Tem itens em papel' : 'Só digital') },
        { header: 'Descarte do papel', cell: ({ metodoDescarte }) => metodoDescarte ?? '—' },
      ]}
      rows={itens}
      rowKey={chaveDoItem}
      rowLabel={({ nome }) => nome}
      empty={{ title: 'Nenhum item.' }}
    />
  );
}
