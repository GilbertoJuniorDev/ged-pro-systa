'use client';

import type { ReactNode } from 'react';
import { ArrowRightLeft, FolderTree } from 'lucide-react';
import type { DocumentDto } from '@/types';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { FASE_LABEL } from '@/lib/fases';
import { cn, formatarDataCivil } from '@/lib/utils';
import { InfoNote } from '@/components/ui/info-note';
import { DESTINACAO_LABEL } from '@/components/admin/plano-classificacao/plano-classificacao-labels';
import { podeDarClasse } from './atos-de-classificacao';
import type { ItemSemClasse } from './classificar-dialog';
import { itemAClassificar } from './item-a-classificar';
import { situacaoTransferencia } from './situacao-transferencia';

/** O ato escolhido no quadro. A janela é de quem o mostra. */
export type AtoDoCiclo = { readonly tipo: 'transferir' } | { readonly tipo: 'classificar'; readonly item: ItemSemClasse };

interface Props {
  readonly document: DocumentDto;
  /** O Dossiê do Documento, se a pessoa pode vê-lo. */
  readonly dossie: DocumentDto['dossie'];
  readonly onAct: (ato: AtoDoCiclo) => void;
}

/** Por que não há data prevista. Só diz o que a API informa: nulo quando há data. */
function motivoSemData(document: DocumentDto): string | null {
  const { fase, classe, dossieId, temporalidadeId, vencimentoCorrente } = document;
  if (fase === 'PERMANENTE') return null;
  if (!temporalidadeId) {
    if (classe !== null) return 'Nenhuma Temporalidade foi aplicada a este documento: sem ela, os prazos não contam.';
    return dossieId === null
      ? 'Este documento não tem Classe: sem ela, os prazos não contam.'
      : 'O Dossiê deste documento não tem Classe: sem ela, os prazos não contam.';
  }
  if (fase !== 'CORRENTE' || vencimentoCorrente) return null;
  return dossieId === null
    ? 'O prazo conta a partir do encerramento do Dossiê, e este documento não está em nenhum.'
    : 'O prazo só começa a contar quando o Dossiê, ou o Arquivo em que ele está, for encerrado.';
}

function textoDaTransferencia({ vencimentoCorrente, aptoTransferencia }: DocumentDto): string {
  if (!vencimentoCorrente) return 'Sem data prevista';
  const data = formatarDataCivil(vencimentoCorrente);
  return aptoTransferencia ? `Prazo da Fase Corrente cumprido em ${data}` : `Transferência prevista para ${data}`;
}

function textoDaDestinacao({ fase, temporalidadeId, vencimentoIntermediario, aguardandoDestinacao }: DocumentDto): string {
  if (vencimentoIntermediario) {
    const data = formatarDataCivil(vencimentoIntermediario);
    return aguardandoDestinacao ? `Prazo da Fase Intermediária cumprido em ${data}` : `Prevista para ${data}`;
  }
  // O prazo da Intermediária conta do dia em que o documento é transferido.
  return fase === 'CORRENTE' && temporalidadeId ? 'A data será conhecida depois da transferência' : 'Sem data prevista';
}

function Etapa({ numero, nome, isCurrent, children }: { numero: number; nome: string; isCurrent: boolean; children: ReactNode }) {
  return (
    <li
      aria-current={isCurrent ? 'step' : undefined}
      className={cn('flex min-w-0 gap-3 rounded-control border p-3', isCurrent ? 'border-primary bg-primary-soft' : 'border-border')}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
          isCurrent ? 'bg-primary text-primary-foreground' : 'bg-foreground/10 text-foreground',
        )}
      >
        {numero}
      </span>
      <div className="min-w-0 text-sm text-foreground">
        <p className="font-semibold">{nome}</p>
        {isCurrent && <p className="text-xs font-medium">Fase atual</p>}
        <div className="mt-1 space-y-0.5">{children}</div>
      </div>
    </li>
  );
}

function Selo({ className, children }: { readonly className: string; readonly children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', className)}>
      {children}
    </span>
  );
}

function Etapas({ document }: { readonly document: DocumentDto }) {
  const { fase, faseDesde, vencimentoCorrente, destinacao } = document;
  const desde = faseDesde && <p>Desde {formatarDataCivil(faseDesde)}</p>;

  return (
    <ol className="grid gap-3 md:grid-cols-3">
      <Etapa numero={1} nome={FASE_LABEL.CORRENTE} isCurrent={fase === 'CORRENTE'}>
        {fase === 'CORRENTE' ? desde : <p>Concluída</p>}
        {fase !== 'CORRENTE' && vencimentoCorrente && <p>Prazo da Fase: {formatarDataCivil(vencimentoCorrente)}</p>}
      </Etapa>
      <Etapa numero={2} nome={FASE_LABEL.INTERMEDIARIA} isCurrent={fase === 'INTERMEDIARIA'}>
        {fase === 'CORRENTE' && <p>{textoDaTransferencia(document)}</p>}
        {fase === 'INTERMEDIARIA' && desde}
        {fase === 'PERMANENTE' && <p>Concluída</p>}
      </Etapa>
      <Etapa
        numero={3}
        nome={fase === 'PERMANENTE' ? FASE_LABEL.PERMANENTE : 'Destinação final'}
        isCurrent={fase === 'PERMANENTE'}
      >
        {destinacao && <p>{DESTINACAO_LABEL[destinacao]}</p>}
        {fase === 'PERMANENTE' ? desde : <p>{textoDaDestinacao(document)}</p>}
      </Etapa>
    </ol>
  );
}

/**
 * Onde o Documento está no ciclo de vida, desde quando e o que vem depois. Só no GED: no RED não há
 * Fase, e a API não a envia.
 */
export function CicloDeVida({ document, dossie, onAct }: Props) {
  const { isGed } = useModoUso();
  const { temNoDepartamento } = usePermissions();
  if (!isGed || !document.fase) return null;

  const motivo = motivoSemData(document);
  const situacao = document.fase === 'CORRENTE' ? situacaoTransferencia(document) : null;
  const item =
    situacao === 'SEM_CLASSE' && podeDarClasse(document, temNoDepartamento('PROTOCOLAR')) ? itemAClassificar(document, dossie) : null;
  // As mesmas condições da lista de Transferências.
  const podeTransferir = (situacao === 'APTO' || situacao === 'AGUARDANDO') && document.acoes?.includes('TRANSFERIR_RECOLHER');
  const botao =
    'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-primary/40 px-4 text-sm font-medium text-primary transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <section aria-labelledby="ciclo-de-vida" className="mb-6 rounded-card border border-border bg-surface p-4 sm:p-6">
      <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="ciclo-de-vida" className="text-lg font-semibold text-foreground">
            Ciclo de vida
          </h2>
          {document.aptoTransferencia && <Selo className="text-success ring-success/40">Apto para transferência</Selo>}
          {document.aguardandoDestinacao && <Selo className="text-warning ring-warning/40">Aguardando destinação</Selo>}
        </div>
        {podeTransferir && (
          <button type="button" onClick={() => onAct({ tipo: 'transferir' })} className={botao}>
            <ArrowRightLeft className="size-4" aria-hidden="true" />
            Transferir
          </button>
        )}
        {item && (
          <button type="button" onClick={() => onAct({ tipo: 'classificar', item })} className={botao}>
            <FolderTree className="size-4" aria-hidden="true" />
            {item.tipo === 'dossie' ? 'Classificar dossiê' : 'Classificar'}
          </button>
        )}
      </div>

      <Etapas document={document} />
      {motivo && (
        <div className="mt-4">
          <InfoNote>
            <p>{motivo}</p>
          </InfoNote>
        </div>
      )}
    </section>
  );
}
