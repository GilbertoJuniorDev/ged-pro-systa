'use client';

import type { ReactNode } from 'react';
import type { DocumentDto } from '@/types';
import { useModoUso } from '@/hooks/use-modo-uso';
import { FASE_LABEL } from '@/lib/fases';
import { SituacaoBadge } from './situacao-badge';
import { DESTINACAO_LABEL } from '@/components/admin/plano-classificacao/plano-classificacao-labels';

// Fase, prazos e Destinação do Documento: só no GED. No RED não aparecem (em vez de
// vazios) — e a API já os omite.

interface Props {
  readonly document: DocumentDto;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR');
}

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${className}`}
    >
      {children}
    </span>
  );
}

// No RED, no lugar da Fase, a Situação (Ativo/Arquivado).
export function CicloDeVidaBadges({ document }: Props) {
  const { isGed } = useModoUso();
  if (!isGed) return document.situacao ? <SituacaoBadge situacao={document.situacao} /> : null;
  if (!document.fase) return null;

  return (
    <>
      <Badge
        className={
          document.fase === 'CORRENTE'
            ? 'bg-primary-soft text-primary'
            : 'bg-foreground/10 text-muted-foreground'
        }
      >
        {FASE_LABEL[document.fase]}
      </Badge>
      {document.aptoTransferencia && (
        <Badge className="ring-1 ring-inset ring-success/40 text-success">
          Apto para transferência
        </Badge>
      )}
      {document.aguardandoDestinacao && (
        <Badge className="ring-1 ring-inset ring-warning/40 text-warning">
          Aguardando destinação
        </Badge>
      )}
    </>
  );
}

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</dt>
      <dd className="mt-1 text-sm text-foreground">{children}</dd>
    </div>
  );
}

// Itens de uma lista `<dl>` de detalhes do Documento.
export function CicloDeVidaCampos({ document }: Props) {
  const { isGed } = useModoUso();
  if (!isGed || !document.fase) return null;

  return (
    <>
      <Campo label="Na fase atual desde">{formatDate(document.faseDesde)}</Campo>
      <Campo label="Vencimento (corrente)">{formatDate(document.vencimentoCorrente)}</Campo>
      {document.vencimentoIntermediario && (
        <Campo label="Vencimento (intermediária)">
          {formatDate(document.vencimentoIntermediario)}
        </Campo>
      )}
      <Campo label="Destinação">
        {document.destinacao ? DESTINACAO_LABEL[document.destinacao] : '—'}
      </Campo>
    </>
  );
}
