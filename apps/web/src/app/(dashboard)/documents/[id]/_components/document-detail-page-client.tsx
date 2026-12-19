'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { NivelAcesso } from '@/types';
import { useDocument, useDownloadDocument } from '@/hooks/use-documents';
import { ExcluirDocumentoDialog } from '@/components/documents/excluir-documento-dialog';
import { ExclusaoPendenteBadge } from '@/components/documents/exclusao-pendente-badge';
import { useCancelarPedidoExclusao } from '@/hooks/use-exclusao-pendente';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useModoUso } from '@/hooks/use-modo-uso';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { useDepartmentName } from '@/hooks/use-active-department';
import { rotuloClasse } from '@/lib/classes';
import { useDossieOptions } from '@/hooks/use-dossies';
import { useUsers } from '@/hooks/use-users';
import { usePermissions } from '@/hooks/use-permissions';
import { useAuth } from '@/hooks/use-auth';
import { formatarDataCivil, formatBytes } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { EditDocumentClassificationDialog } from '@/components/documents/edit-document-classification-dialog';
import { CicloDeVidaBadges, CicloDeVidaCampos } from '@/components/documents/ciclo-de-vida';
import { ProtocoloDetails } from '@/components/documents/protocolo-details';
import { EditConfidentialityDialog } from './edit-confidentiality-dialog';

const NIVEL_ACESSO_BADGE: Record<NivelAcesso, string> = {
  PUBLICO: 'bg-foreground/10 text-muted-foreground',
  RESTRITO: 'ring-1 ring-inset ring-warning/40 text-warning',
  SIGILOSO: 'bg-danger/10 text-danger',
};

const NIVEL_ACESSO_LABEL: Record<NivelAcesso, string> = {
  PUBLICO: 'Público',
  RESTRITO: 'Restrito',
  SIGILOSO: 'Sigiloso',
};

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR');
}

interface FieldProps {
  label: string;
  children: React.ReactNode;
}

function Field({ label, children }: FieldProps) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</dt>
      <dd className="mt-1 text-sm text-foreground">{children}</dd>
    </div>
  );
}

export function DocumentDetailPageClient({ id }: { id: string }) {
  const router = useRouter();
  const { data: document, isLoading, isError } = useDocument(id);
  const nomeDepartamento = useDepartmentName();
  const { data: dossies } = useDossieOptions(document?.departamentoId ?? undefined);
  const { data: users } = useUsers();
  const downloadDocument = useDownloadDocument();
  const { hasPermission } = usePermissions();
  const canManageConfidentiality = hasPermission('DOCUMENTS_MANAGE_CONFIDENTIALITY');
  const canEdit = hasPermission('DOCUMENTS_EDIT');
  const { isGed } = useModoUso();
  // No GED a exclusão direta não existe: pede-se a exclusão, aprovada por outro usuário.
  const canExcluir = hasPermission('DOCUMENTS_DELETE');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showCancelarPedido, setShowCancelarPedido] = useState(false);
  const cancelarPedido = useCancelarPedidoExclusao();
  const { user } = useAuth();
  const [showEditConfidentiality, setShowEditConfidentiality] = useState(false);
  const [showEditClassification, setShowEditClassification] = useState(false);

  const backLink = (
    <Link
      href="/documents"
      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      ← Documentos
    </Link>
  );

  if (isLoading) {
    return (
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mb-6">{backLink}</div>
        <div className="rounded-2xl border border-border bg-surface p-6">
          <Skeleton className="h-7 w-64 mb-4" />
          <div className="grid grid-cols-2 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (isError || !document) {
    return (
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mb-6">{backLink}</div>
        <p className="text-danger text-sm">Documento não encontrado.</p>
      </main>
    );
  }

  const dossie = document.dossieId ? dossies?.find((d) => d.id === document.dossieId) : undefined;
  const dossieNome = document.dossieId ? (dossie?.nome ?? '—') : null;
  // Documento em Dossiê não tem Classe própria: a API devolve nele a Classe do Dossiê.
  const classeLabel = rotuloClasse(document.classe);

  // "Também visível para…" — só aparece quando há liberação extra além do
  // padrão do nível: departamentos adicionais em Restrito, ou os usuários
  // liberados em Sigiloso (o próprio departamento do documento, em
  // Restrito, já tem acesso implícito e não entra aqui).
  const extraAccessNames: string[] =
    document.nivelAcesso === 'RESTRITO' && document.acessoDepartamentoIds.length > 0
      ? document.acessoDepartamentoIds
          .map(nomeDepartamento)
          .filter((nome) => nome !== '—')
      : document.nivelAcesso === 'SIGILOSO'
        ? document.acessoUsuarioIds
            .map((userId) => users?.find((u) => u.id === userId)?.name)
            .filter((nome): nome is string => Boolean(nome))
        : [];

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-6">{backLink}</div>

      <div className="rounded-2xl border border-border bg-surface p-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold break-words text-foreground">{document.nome}</h1>
            {document.descricao && <p className="mt-1 text-sm text-muted-foreground">{document.descricao}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${NIVEL_ACESSO_BADGE[document.nivelAcesso]}`}
              >
                {NIVEL_ACESSO_LABEL[document.nivelAcesso]}
              </span>
              <CicloDeVidaBadges document={document} />
              <ExclusaoPendenteBadge document={document} />
            </div>
            {document.exclusaoPendente && (
              <p className="mt-2 text-xs text-muted-foreground">
                Motivo do pedido de exclusão:{' '}
                <span className="text-foreground">{document.exclusaoPendente.motivo}</span>
              </p>
            )}
            {extraAccessNames.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                Também visível para: <span className="text-foreground">{extraAccessNames.join(', ')}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => downloadDocument.mutate({ id: document.id, filename: document.arquivoNome })}
              disabled={downloadDocument.isPending}
              className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors disabled:opacity-50"
            >
              Baixar
            </button>
            {canManageConfidentiality && (
              <button
                onClick={() => setShowEditConfidentiality(true)}
                className="px-4 py-2 text-sm text-foreground hover:text-foreground border border-border hover:border-muted-foreground rounded-pill transition-colors"
              >
                Alterar nível de acesso
              </button>
            )}
            {canEdit && (
              <button
                onClick={() => setShowEditClassification(true)}
                className="px-4 py-2 text-sm text-foreground hover:text-foreground border border-border hover:border-muted-foreground rounded-pill transition-colors"
              >
                Alterar classificação
              </button>
            )}
            {canExcluir && !document.exclusaoPendente && (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="px-4 py-2 text-sm text-danger border border-danger/40 hover:border-danger rounded-pill transition-colors"
              >
                {isGed ? 'Pedir exclusão' : 'Excluir'}
              </button>
            )}
            {/* Só quem pediu desiste do pedido; os demais recusam em Exclusões pendentes. */}
            {canExcluir &&
              document.exclusaoPendente &&
              document.exclusaoPendente.solicitadaPor === (user?.id ?? user?.sub) && (
              <button
                onClick={() => setShowCancelarPedido(true)}
                className="px-4 py-2 text-sm text-foreground hover:text-foreground border border-border hover:border-muted-foreground rounded-pill transition-colors"
              >
                Cancelar pedido de exclusão
              </button>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 border-t border-border pt-6">
          <ProtocoloDetails document={document} />
          <Field label="Departamento">
            {document.departamentoId === null ? (
              <SemDepartamentoBadge />
            ) : (
              nomeDepartamento(document.departamentoId)
            )}
          </Field>
          <Field label="Classe">{classeLabel}</Field>
          <Field label="Dossiê">{dossieNome ?? <span className="italic text-muted-foreground">Avulso</span>}</Field>
          <Field label="Validade">{document.validade ? formatarDataCivil(document.validade) : '—'}</Field>
          <CicloDeVidaCampos document={document} />
          <Field label="Arquivo">{document.arquivoNome}</Field>
          <Field label="Tipo">{document.arquivoMimeType}</Field>
          <Field label="Tamanho">{formatBytes(document.arquivoTamanho)}</Field>
          <Field label="Criado em">{formatDate(document.createdAt)}</Field>
          <Field label="Atualizado em">{formatDate(document.updatedAt)}</Field>
        </dl>
      </div>

      {showDeleteConfirm && (
        <ExcluirDocumentoDialog
          documento={document}
          onClose={() => setShowDeleteConfirm(false)}
          // No GED o pedido não tira o documento do Acervo: segue na tela, com o selo.
          onExcluido={isGed ? undefined : () => router.push('/documents')}
        />
      )}

      {showCancelarPedido && (
        <ConfirmDialog
          title="Cancelar pedido de exclusão?"
          description={`O documento "${document.nome}" deixa de ter exclusão pendente e continua no Acervo.`}
          confirmLabel="Cancelar pedido"
          pendingLabel="Cancelando…"
          isPending={cancelarPedido.isPending}
          onConfirm={() =>
            cancelarPedido.mutate(document.id, { onSuccess: () => setShowCancelarPedido(false) })
          }
          onCancel={() => setShowCancelarPedido(false)}
        />
      )}

      {showEditConfidentiality && (
        <EditConfidentialityDialog document={document} onClose={() => setShowEditConfidentiality(false)} />
      )}

      {showEditClassification && (
        <EditDocumentClassificationDialog document={document} onClose={() => setShowEditClassification(false)} />
      )}
    </main>
  );
}
