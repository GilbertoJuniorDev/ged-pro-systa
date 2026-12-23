'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileQuestion } from 'lucide-react';
import type { DocumentDto } from '@/types';
import { ApiError } from '@/lib/api-client';
import { useDocument } from '@/hooks/use-documents';
import { useCancelarPedidoExclusao } from '@/hooks/use-exclusao-pendente';
import { useLocalizacaoDoDocumento } from '@/hooks/use-localizacao-do-documento';
import { useModoUso } from '@/hooks/use-modo-uso';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { CicloDeVida, type AtoDoCiclo } from '@/components/documents/ciclo-de-vida';
import { ClassificarDialog } from '@/components/documents/classificar-dialog';
import { EditDocumentClassificationDialog } from '@/components/documents/edit-document-classification-dialog';
import { ExcluirDocumentoDialog } from '@/components/documents/excluir-documento-dialog';
import { TransferirDialog } from '@/components/documents/transferir-dialog';
import { DocumentCabecalho, type JanelaDoCabecalho } from './document-cabecalho';
import { DocumentMetadados } from './document-metadados';
import { DocumentTrilha } from './document-trilha';
import { EditConfidentialityDialog } from './edit-confidentiality-dialog';

// Um id malformado no endereço dá 400; na Lixeira ou fora do acesso do usuário, 404.
const NAO_EXISTE: readonly number[] = [400, 404];

type Janela = { readonly tipo: JanelaDoCabecalho } | AtoDoCiclo;

const Tela = ({ children }: { readonly children: ReactNode }) => (
  <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
);

export function DocumentDetailPageClient({ id }: { readonly id: string }) {
  const router = useRouter();
  const { data: document, error } = useDocument(id);
  const [foiExcluido, setFoiExcluido] = useState(false);
  const naoExiste = error instanceof ApiError && NAO_EXISTE.includes(error.statusCode);

  // Excluído por aqui: a consulta já responde 404 enquanto o Acervo abre.
  if (foiExcluido || (!document && !error)) {
    return (
      <Tela>
        <div aria-busy="true" className="space-y-6">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </Tela>
    );
  }

  // Uma releitura que falha por outro motivo não apaga o que já está na tela.
  if (!document || naoExiste) {
    return (
      <Tela>
        <EmptyState
          icon={<FileQuestion className="size-8" strokeWidth={1.5} aria-hidden="true" />}
          title={naoExiste ? 'Documento não encontrado.' : 'Erro ao carregar o documento.'}
          suggestions={
            naoExiste ? ['Ele pode estar na Lixeira, ter sido apagado, ou você não tem acesso a ele.'] : undefined
          }
          action={
            <Link
              href="/documents"
              className="mt-2 inline-flex min-h-11 items-center rounded-pill border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Ir para o Acervo
            </Link>
          }
        />
      </Tela>
    );
  }

  return (
    <Tela>
      <Detalhe
        document={document}
        onExcluido={() => {
          setFoiExcluido(true);
          router.push('/documents');
        }}
      />
    </Tela>
  );
}

function Detalhe({ document, onExcluido }: { readonly document: DocumentDto; readonly onExcluido: () => void }) {
  const { isGed } = useModoUso();
  const localizacao = useLocalizacaoDoDocumento(document);
  const cancelarPedido = useCancelarPedidoExclusao();
  const [janela, setJanela] = useState<Janela | null>(null);
  const fechar = () => setJanela(null);

  return (
    <>
      <div className="mb-4">
        <DocumentTrilha nome={document.nome} localizacao={localizacao} />
      </div>
      <DocumentCabecalho document={document} onOpen={(tipo) => setJanela({ tipo })} />
      <CicloDeVida document={document} dossie={localizacao.dossie.item} onAct={setJanela} />
      <DocumentMetadados document={document} localizacao={localizacao} />

      {janela?.tipo === 'excluir' && (
        <ExcluirDocumentoDialog
          documento={document}
          onClose={fechar}
          // No GED o pedido não tira o documento do Acervo: segue na tela, com o selo.
          onExcluido={isGed ? undefined : onExcluido}
        />
      )}
      {janela?.tipo === 'cancelar-pedido' && (
        <ConfirmDialog
          title="Cancelar pedido de exclusão?"
          description={`O documento "${document.nome}" deixa de ter exclusão pendente e continua no Acervo.`}
          confirmLabel="Cancelar pedido"
          pendingLabel="Cancelando…"
          isPending={cancelarPedido.isPending}
          onConfirm={() => cancelarPedido.mutate(document.id, { onSuccess: fechar })}
          onCancel={fechar}
        />
      )}
      {janela?.tipo === 'nivel-de-acesso' && <EditConfidentialityDialog document={document} onClose={fechar} />}
      {janela?.tipo === 'classificacao' && <EditDocumentClassificationDialog document={document} onClose={fechar} />}
      {janela?.tipo === 'transferir' && <TransferirDialog documento={document} onClose={fechar} />}
      {janela?.tipo === 'classificar' && <ClassificarDialog item={janela.item} onClose={fechar} />}
    </>
  );
}
