'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { DocumentDto } from '@/types';
import { useDocuments, useTransferDocument } from '@/hooks/use-documents';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { ClasseFilter } from './classe-filter';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const PAGE_LIMIT = 20;
const TABLE_COLUMN_COUNT = 7;

// ─── Subcomponentes ─────────────────────────────────────────────────────────

interface TransferConfirmProps {
  document: DocumentDto;
  classeLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
}

function TransferConfirm({ document, classeLabel, onConfirm, onCancel, isPending }: TransferConfirmProps) {
  return (
    <ConfirmDialog
      title="Transferir documento?"
      description={
        <>
          <p className="mb-4">
            O documento <span className="font-medium text-foreground">&quot;{document.nome}&quot;</span>{' '}
            será movido da Fase Corrente para a Intermediária. Esta ação registra a data de
            transferência e não pode ser desfeita por aqui.
          </p>
          <dl className="space-y-1.5 rounded-control bg-foreground/10 px-3 py-2.5">
            <div className="flex justify-between gap-4">
              <dt>Classe</dt>
              <dd className="min-w-0 break-words text-right text-foreground">{classeLabel}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Vencimento</dt>
              <dd className="text-right text-foreground">
                {document.vencimentoCorrente
                  ? new Date(document.vencimentoCorrente).toLocaleDateString('pt-BR')
                  : '—'}
              </dd>
            </div>
          </dl>
        </>
      }
      confirmLabel="Transferir"
      pendingLabel="Transferindo…"
      isPending={isPending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function SkeletonRow() {
  return (
    <tr className="border-b border-border">
      {Array.from({ length: TABLE_COLUMN_COUNT }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div
            className="h-4 rounded bg-border animate-pulse"
            style={{ width: i === TABLE_COLUMN_COUNT - 1 ? '40%' : '70%' }}
          />
        </td>
      ))}
    </tr>
  );
}

interface StatTileProps {
  label: string;
  value: number;
  accent: string;
}

function StatTile({ label, value, accent }: StatTileProps) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${accent}`}>{value}</p>
    </div>
  );
}

// ─── Componente principal ──────────────────────────────────────────────────

export function TransferenciaList() {
  const router = useRouter();
  const pathname = usePathname();
  // No endereço, para o atalho do Dashboard abrir já só com os aptos.
  const onlyEligible = useSearchParams().get('aptos') === '1';
  const { departmentId } = useActiveDepartment();
  const nomeDepartamento = useDepartmentName();
  const [classeId, setClasseId] = useState('');
  const [page, setPage] = useState(1);
  const [transferTarget, setTransferTarget] = useState<DocumentDto | null>(null);

  const filtros = {
    fase: 'CORRENTE',
    departamentoId: departmentId,
    classeId: classeId || undefined,
  } as const;
  // O total de aptos vem da API, da lista inteira: é o mesmo número do Dashboard.
  const aptos = useDocuments({ ...filtros, aptoTransferencia: true, limit: 1 });
  const { data, isLoading, isError } = useDocuments({
    ...filtros,
    aptoTransferencia: onlyEligible || undefined,
    page,
    limit: PAGE_LIMIT,
  });
  const transferDocument = useTransferDocument();

  if (isError) {
    return <p className="text-danger text-sm py-4">Erro ao carregar documentos.</p>;
  }

  // Documento sem Temporalidade (não classificado) não tem prazo a calcular — fora da lista.
  const documentos = (data?.data ?? []).filter((d) => d.temporalidadeId != null);
  const emCorrenteCount = documentos.length;

  const total = data?.total ?? 0;
  const limit = data?.limit ?? PAGE_LIMIT;
  const totalPages = total > 0 ? Math.ceil(total / limit) : 1;
  const currentPage = data?.page ?? page;

  const filtersActive = Boolean(classeId) || onlyEligible;

  return (
    <>
      {!isLoading && emCorrenteCount > 0 && (
        <div className="mb-6 grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-xl">
          {!onlyEligible && (
            <StatTile label="Em Corrente" value={emCorrenteCount} accent="text-foreground" />
          )}
          {aptos.data && (
            <StatTile label="Aptos para transferência" value={aptos.data.total} accent="text-success" />
          )}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-64">
          <label className="block text-sm text-muted-foreground mb-1">Classe</label>
          <ClasseFilter
            value={classeId}
            onChange={(value) => {
              setClasseId(value);
              setPage(1);
            }}
          />
        </div>
        <label className="flex items-center gap-2 pb-2.5 cursor-pointer select-none">
          <Checkbox
            checked={onlyEligible}
            onChange={(e) => {
              router.replace(e.target.checked ? `${pathname}?aptos=1` : pathname, { scroll: false });
              setPage(1);
            }}
          />
          <span className="text-sm text-foreground">Mostrar apenas aptos</span>
        </label>
      </div>

      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface">
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Nome</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Classe</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Departamento</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Em Corrente Desde</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Vencimento</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
            ) : documentos.length === 0 ? (
              <tr>
                <td colSpan={TABLE_COLUMN_COUNT} className="px-4 py-10 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M9 12h6m-6 4h4m-7 5h10a2 2 0 002-2V7.828a2 2 0 00-.586-1.414l-3.828-3.828A2 2 0 0012.172 2H6a2 2 0 00-2 2v14a2 2 0 002 2z"
                      />
                    </svg>
                    <p>
                      {filtersActive
                        ? 'Nenhum documento apto encontrado com os filtros atuais.'
                        : 'Nenhum documento na fase corrente.'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              documentos.map((doc) => (
                <tr key={doc.id} className="hover:bg-foreground/5 transition-colors">
                  <td className="px-4 py-3 text-foreground font-medium">{doc.nome}</td>
                  <td className="px-4 py-3 text-muted-foreground">{rotuloClasseDoDocumento(doc)}</td>
                  <td className="px-4 py-3 text-muted-foreground">{nomeDepartamento(doc.departamentoId)}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {doc.faseDesde ? new Date(doc.faseDesde).toLocaleDateString('pt-BR') : '—'}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {doc.vencimentoCorrente ? new Date(doc.vencimentoCorrente).toLocaleDateString('pt-BR') : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        doc.aptoTransferencia
                          ? 'ring-1 ring-inset ring-success/40 text-success'
                          : 'bg-foreground/10 text-muted-foreground'
                      }`}
                    >
                      {doc.aptoTransferencia ? 'Apto' : 'Aguardando prazo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setTransferTarget(doc)}
                      className="px-3 py-1.5 text-xs text-primary hover:text-primary-hover border border-primary/40 hover:border-primary rounded-pill transition-colors"
                    >
                      Transferir
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {total} documento{total !== 1 ? 's' : ''} · Página {currentPage} de {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="px-3 py-1.5 rounded-pill border border-border hover:border-muted-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Anterior
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="px-3 py-1.5 rounded-pill border border-border hover:border-muted-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Próxima
            </button>
          </div>
        </div>
      )}

      {transferTarget && (
        <TransferConfirm
          document={transferTarget}
          classeLabel={rotuloClasseDoDocumento(transferTarget)}
          isPending={transferDocument.isPending}
          onConfirm={() => {
            transferDocument.mutate(transferTarget.id, {
              onSuccess: () => setTransferTarget(null),
            });
          }}
          onCancel={() => setTransferTarget(null)}
        />
      )}
    </>
  );
}
