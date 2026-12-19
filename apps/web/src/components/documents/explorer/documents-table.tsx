'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FileStack } from 'lucide-react';
import type { NivelAcesso, DocumentDto } from '@/types';
import { useDownloadDocument } from '@/hooks/use-documents';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { usePermissions } from '@/hooks/use-permissions';
import { useModoUso } from '@/hooks/use-modo-uso';
import {
  DataTable,
  DataTableHead,
  DataTableTh,
  DataTableBody,
  DataTableRow,
  DataTableTd,
} from '@/components/ui/data-table';
import { TableSkeletonRows } from '@/components/ui/table-skeleton-rows';
import { EmptyState } from '@/components/ui/empty-state';
import { ExcluirDocumentoDialog } from '@/components/documents/excluir-documento-dialog';
import { ExclusaoPendenteBadge } from '@/components/documents/exclusao-pendente-badge';
import { EditDocumentClassificationDialog } from '@/components/documents/edit-document-classification-dialog';
import { formatBytes } from '@/lib/utils';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { FASE_LABEL } from '@/lib/fases';
import { SemDepartamentoBadge } from '../sem-departamento-badge';
import { SituacaoBadge } from '../situacao-badge';

const NIVEL_ACESSO_BADGE: Record<NivelAcesso, string> = {
  PUBLICO: 'bg-foreground/5 text-muted-foreground',
  RESTRITO: 'ring-1 ring-inset ring-warning/40 text-warning',
  SIGILOSO: 'bg-danger/10 text-danger',
};

const NIVEL_ACESSO_LABEL: Record<NivelAcesso, string> = {
  PUBLICO: 'Público',
  RESTRITO: 'Restrito',
  SIGILOSO: 'Sigiloso',
};

interface Props {
  documents: readonly DocumentDto[];
  isLoading: boolean;
  departamentoNomeById: (departamentoId: string | null) => string;
  showDossieColumn?: boolean;
  emptyTitle: string;
  emptySuggestions?: readonly string[];
}

export function DocumentsTable({
  documents,
  isLoading,
  departamentoNomeById,
  showDossieColumn = true,
  emptyTitle,
  emptySuggestions,
}: Props) {
  const { drillDossie } = useExplorerParams();
  const downloadDocument = useDownloadDocument();
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission('DOCUMENTS_EDIT');
  // No RED, Fase não existe para o usuário: no lugar dela, a coluna Situação.
  const { isGed } = useModoUso();
  // No GED a exclusão direta não existe: o botão pede a exclusão (aprovada por outro usuário).
  const canExcluir = hasPermission('DOCUMENTS_DELETE');
  const [deleteTarget, setDeleteTarget] = useState<DocumentDto | null>(null);
  const [editTarget, setEditTarget] = useState<DocumentDto | null>(null);

  const columns = 7 + (showDossieColumn ? 1 : 0);

  return (
    <>
      <DataTable>
        <DataTableHead>
          <DataTableTh>Nome</DataTableTh>
          <DataTableTh>Departamento</DataTableTh>
          <DataTableTh>Classe</DataTableTh>
          {showDossieColumn && <DataTableTh>Dossiê</DataTableTh>}
          <DataTableTh>Nível de acesso</DataTableTh>
          <DataTableTh>{isGed ? 'Fase' : 'Situação'}</DataTableTh>
          <DataTableTh align="right">Tamanho</DataTableTh>
          <DataTableTh align="right">Ações</DataTableTh>
        </DataTableHead>
        <DataTableBody>
          {isLoading ? (
            <TableSkeletonRows columns={columns} />
          ) : documents.length === 0 ? (
            <tr>
              <td colSpan={columns}>
                <EmptyState
                  icon={<FileStack className="h-8 w-8" strokeWidth={1.5} />}
                  title={emptyTitle}
                  suggestions={emptySuggestions}
                />
              </td>
            </tr>
          ) : (
            documents.map((doc) => (
              <DataTableRow key={doc.id}>
                <DataTableTd>
                  <Link
                    href={`/documents/${doc.id}`}
                    className="font-medium text-foreground transition-colors hover:text-primary-hover"
                  >
                    {doc.nome}
                  </Link>
                  {doc.exclusaoPendente && (
                    <div className="mt-1">
                      <ExclusaoPendenteBadge document={doc} />
                    </div>
                  )}
                </DataTableTd>
                <DataTableTd className="text-muted-foreground">
                  {doc.departamentoId ? (
                    departamentoNomeById(doc.departamentoId)
                  ) : (
                    <SemDepartamentoBadge />
                  )}
                </DataTableTd>
                <DataTableTd className="text-muted-foreground">
                  {doc.classe ? (
                    rotuloClasseDoDocumento(doc)
                  ) : (
                    <span className="italic text-muted-foreground">{rotuloClasseDoDocumento(doc)}</span>
                  )}
                </DataTableTd>
                {showDossieColumn && (
                  <DataTableTd className="text-muted-foreground">
                    {doc.dossieId ? (
                      <button
                        onClick={() => drillDossie(undefined, doc.dossieId as string)}
                        className="cursor-pointer text-primary transition-colors hover:text-primary-hover"
                      >
                        Ver dossiê →
                      </button>
                    ) : (
                      <span className="italic text-muted-foreground">Avulso</span>
                    )}
                  </DataTableTd>
                )}
                <DataTableTd>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${NIVEL_ACESSO_BADGE[doc.nivelAcesso]}`}
                  >
                    {NIVEL_ACESSO_LABEL[doc.nivelAcesso]}
                  </span>
                </DataTableTd>
                {!isGed && (
                  <DataTableTd>
                    {doc.situacao && <SituacaoBadge situacao={doc.situacao} />}
                  </DataTableTd>
                )}
                {isGed && (
                  <DataTableTd>
                    {doc.fase && (
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                          doc.fase === 'CORRENTE'
                            ? 'bg-primary-soft text-primary'
                            : 'bg-foreground/5 text-muted-foreground'
                        }`}
                      >
                        {FASE_LABEL[doc.fase]}
                      </span>
                    )}
                  </DataTableTd>
                )}
                <DataTableTd align="right" className="tabular-nums text-muted-foreground">
                  {formatBytes(doc.arquivoTamanho)}
                </DataTableTd>
                <DataTableTd align="right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => downloadDocument.mutate({ id: doc.id, filename: doc.arquivoNome })}
                      disabled={downloadDocument.isPending}
                      className="cursor-pointer rounded-pill border border-primary/40 px-3 py-1 text-xs text-primary transition-colors hover:border-primary hover:text-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Baixar
                    </button>
                    {canEdit && (
                      <button
                        onClick={() => setEditTarget(doc)}
                        className="cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
                      >
                        Editar
                      </button>
                    )}
                    {canExcluir && !doc.exclusaoPendente && (
                      <button
                        onClick={() => setDeleteTarget(doc)}
                        className="cursor-pointer rounded-pill border border-danger/40 px-3 py-1 text-xs text-danger transition-colors hover:border-danger"
                      >
                        {isGed ? 'Pedir exclusão' : 'Excluir'}
                      </button>
                    )}
                  </div>
                </DataTableTd>
              </DataTableRow>
            ))
          )}
        </DataTableBody>
      </DataTable>

      {deleteTarget && (
        <ExcluirDocumentoDialog documento={deleteTarget} onClose={() => setDeleteTarget(null)} />
      )}

      {editTarget && (
        <EditDocumentClassificationDialog document={editTarget} onClose={() => setEditTarget(null)} />
      )}
    </>
  );
}
