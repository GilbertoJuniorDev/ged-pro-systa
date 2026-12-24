import { CalendarClock, History, Pencil } from 'lucide-react';
import type { ClasseDto, TemporalidadeDto } from '@/types';
import { rotuloClasse } from '@/lib/classes';
import { formatarDataCivil } from '@/lib/utils';
import { ListTable, type ListColumn } from '@/components/ui/list-table';
import { ClasseSelos } from '@/components/admin/plano-classificacao/classe-selos';
import {
  DESTINACAO_LABEL,
  EVENTO_INICIO_A_PARTIR,
  formatarPrazo,
} from '@/components/admin/plano-classificacao/plano-classificacao-labels';

export interface LinhaTemporalidade {
  readonly classe: ClasseDto;
  readonly vigente: TemporalidadeDto | undefined;
}

type Coluna = ListColumn<LinhaTemporalidade>;

/** Coluna que só tem valor quando a Classe tem Temporalidade. */
const daVigente = (
  header: string,
  cell: (t: TemporalidadeDto) => string,
  resto: Omit<Coluna, 'header' | 'cell' | 'note'> & { readonly note?: (t: TemporalidadeDto) => string } = {},
): Coluna => {
  const { note, ...estilo } = resto;
  return {
    header,
    cell: ({ vigente }) => (vigente ? cell(vigente) : '—'),
    ...(note && {
      note: ({ vigente }: LinhaTemporalidade) => vigente && <span className="text-xs text-muted-foreground">{note(vigente)}</span>,
    }),
    ...estilo,
  };
};

const COLUNAS: readonly Coluna[] = [
  {
    header: 'Classe',
    cell: ({ classe }) => rotuloClasse(classe),
    note: ({ classe, vigente }) => (
      <span className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground empty:hidden">
        <ClasseSelos classe={classe} />
        {!classe.folha && <span>Tem Classes filhas: os prazos ficam nas filhas.</span>}
        {classe.folha && !vigente && (
          <span className="rounded-full px-2 py-0.5 font-medium text-warning ring-1 ring-warning/40 ring-inset">
            Sem Temporalidade
          </span>
        )}
      </span>
    ),
    className: 'wrap-anywhere md:min-w-44',
  },
  daVigente('Fase Corrente', (t) => formatarPrazo(t.prazoCorrente, t.unidade), {
    note: (t) => EVENTO_INICIO_A_PARTIR[t.eventoInicio],
  }),
  daVigente('Fase Intermediária', (t) => formatarPrazo(t.prazoIntermediario, t.unidade)),
  daVigente('Destinação', (t) => DESTINACAO_LABEL[t.destinacao]),
  daVigente('Base legal', (t) => t.baseLegal ?? '—', { className: 'line-clamp-3 wrap-anywhere md:w-max md:max-w-48 md:min-w-32' }),
  daVigente('Versão vigente', (t) => `v${t.versao}`, {
    note: (t) => `desde ${formatarDataCivil(t.vigenteDesde)}`,
    className: 'tabular-nums',
  }),
];

interface Props {
  /** `undefined` = carregando. */
  readonly linhas: readonly LinhaTemporalidade[] | undefined;
  readonly erro: boolean;
  readonly buscando: boolean;
  readonly onAbrir: (classeId: string) => void;
  /** Ausente para quem não pode publicar. */
  readonly onEditar?: (classeId: string) => void;
}

export function TabelaTemporalidade({ linhas, erro, buscando, onAbrir, onEditar }: Props) {
  return (
    <ListTable
      label="Tabela de Temporalidade"
      columns={COLUNAS}
      rows={linhas}
      rowKey={({ classe }) => classe.id}
      rowLabel={({ classe }) => rotuloClasse(classe)}
      error={erro && 'Não foi possível carregar a Tabela de Temporalidade.'}
      empty={{
        icon: <CalendarClock className="size-8" aria-hidden="true" />,
        title: buscando ? 'Nenhuma Classe encontrada.' : 'Nenhuma Classe cadastrada no Plano de Classificação.',
      }}
      onRowOpen={({ classe }) => onAbrir(classe.id)}
      actions={({ classe, vigente }) => [
        classe.folha &&
          onEditar !== undefined && {
            label: vigente ? 'Editar prazos' : 'Definir prazos',
            icon: Pencil,
            onSelect: () => onEditar(classe.id),
          },
        vigente !== undefined && { label: 'Ver histórico', icon: History, onSelect: () => onAbrir(classe.id) },
      ]}
    />
  );
}
