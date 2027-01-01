import type { ItemGestaoDto } from '@ged/types';
import type { DocumentDto } from '@/types';
import { cn } from '@/lib/utils';
import { cumpriuOPrazo } from '@/components/gestao-documental/itens';

const SITUACAO = {
  SEM_CLASSE: { texto: 'Classifique para transferir', cor: 'text-warning ring-warning/40' },
  SEM_TEMPORALIDADE: { texto: 'Sem Temporalidade', cor: 'text-warning ring-warning/40' },
  APTO: { texto: 'Apto', cor: 'text-success ring-success/40' },
  AGUARDANDO: { texto: 'Aguardando prazo', cor: 'text-muted-foreground ring-border' },
} as const;

type Situacao = keyof typeof SITUACAO;

/** Onde um Documento em Fase Corrente está no caminho para a Intermediária. */
export function situacaoTransferencia(
  documento: Pick<DocumentDto, 'classe' | 'temporalidadeId' | 'aptoTransferencia'>,
): Situacao {
  if (documento.classe === null) return 'SEM_CLASSE';
  // Sem Temporalidade a Classe não dá prazo, e a API recusa a transferência.
  if (!documento.temporalidadeId) return 'SEM_TEMPORALIDADE';
  return documento.aptoTransferencia ? 'APTO' : 'AGUARDANDO';
}

/** O mesmo, para um item: um Dossiê só fica apto quando todos os seus Documentos cumprem o prazo. */
export function situacaoDoItem(item: Pick<ItemGestaoDto, 'regra' | 'pendencia'>): Situacao {
  if (item.pendencia === 'SEM_CLASSE' || item.pendencia === 'SEM_TEMPORALIDADE') return item.pendencia;
  return cumpriuOPrazo(item) ? 'APTO' : 'AGUARDANDO';
}

export function SituacaoTransferencia({ situacao }: { readonly situacao: Situacao }) {
  const { texto, cor } = SITUACAO[situacao];
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', cor)}>
      {texto}
    </span>
  );
}
