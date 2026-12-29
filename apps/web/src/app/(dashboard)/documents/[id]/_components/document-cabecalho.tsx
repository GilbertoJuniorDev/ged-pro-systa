'use client';

import { Download, Trash2 } from 'lucide-react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { dataHoraNoFusoDaInstancia } from '@ged/utils';
import type { DocumentDto } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { useDownloadDocument } from '@/hooks/use-documents';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { ActionMenu } from '@/components/ui/action-menu';
import { ExclusaoPendenteBadge } from '@/components/documents/exclusao-pendente-badge';

export type JanelaDoCabecalho = 'nivel-de-acesso' | 'classificacao' | 'excluir' | 'cancelar-pedido';

interface Props {
  readonly document: DocumentDto;
  readonly onOpen: (janela: JanelaDoCabecalho) => void;
}

const FOCO = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const SECUNDARIO = `min-h-11 cursor-pointer rounded-pill border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-muted-foreground ${FOCO}`;

/** O que é o Documento, a entrada dele no sistema e os atos que a pessoa pode fazer. */
export function DocumentCabecalho({ document, onOpen }: Props) {
  const baixar = useDownloadDocument();
  const { temNoDepartamento } = usePermissions();
  const { isGed } = useModoUso();
  const { user } = useAuth();
  const { exclusaoPendente } = document;

  // A API exige a permissão E o alcance de escrita sobre este documento (`podeAlterar`).
  const pode = (permissao: PermissaoDoDepartamento): boolean => document.podeAlterar === true && temNoDepartamento(permissao);
  // Só quem pediu desiste do pedido; os demais o recusam em Exclusões pendentes.
  const podeCancelar =
    pode('EXCLUIR') && exclusaoPendente !== null && exclusaoPendente.solicitadaPor === (user?.id ?? user?.sub);

  return (
    <header className="mb-6 flex flex-col gap-4 rounded-card border border-border glass p-4 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold wrap-anywhere text-foreground">{document.nome}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          <span className="font-medium tabular-nums text-foreground">{document.numeroProtocolo}</span>
          {` · protocolado por ${document.protocoladoPor ?? 'usuário removido ou não registrado'} em ${dataHoraNoFusoDaInstancia(new Date(document.createdAt))}`}
        </p>
        {exclusaoPendente && (
          <div className="mt-3 space-y-1.5">
            <ExclusaoPendenteBadge document={document} />
            <p className="text-sm wrap-anywhere text-foreground">
              {`Exclusão pedida em ${dataHoraNoFusoDaInstancia(new Date(exclusaoPendente.solicitadaEm))}. Motivo: ${exclusaoPendente.motivo}`}
            </p>
          </div>
        )}
      </div>

      <div role="group" aria-label="Ações do documento" className="flex flex-wrap items-center gap-2 empty:hidden lg:max-w-md lg:shrink-0 lg:justify-end">
        {document.acoes?.includes('BAIXAR') && (
          <button
            type="button"
            onClick={() => baixar.mutate({ id: document.id, filename: document.arquivoNome })}
            disabled={baixar.isPending}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 ${FOCO}`}
          >
            <Download className="size-4" aria-hidden="true" />
            Baixar
          </button>
        )}
        {/* Mudar o nível é uma alteração do documento: a API pede as duas permissões. */}
        {pode('GERENCIAR_NIVEL_ACESSO') && temNoDepartamento('EDITAR_DOCUMENTOS') && (
          <button type="button" onClick={() => onOpen('nivel-de-acesso')} className={SECUNDARIO}>
            Alterar nível de acesso
          </button>
        )}
        {pode('EDITAR_DOCUMENTOS') && (
          <button type="button" onClick={() => onOpen('classificacao')} className={SECUNDARIO}>
            Alterar classificação
          </button>
        )}
        {podeCancelar && (
          <button type="button" onClick={() => onOpen('cancelar-pedido')} className={SECUNDARIO}>
            Cancelar pedido de exclusão
          </button>
        )}
        <ActionMenu
          alwaysMenu
          target={document.nome}
          actions={[
            // No GED a exclusão direta não existe: pede-se a exclusão, que outro usuário aprova.
            pode('EXCLUIR') &&
              exclusaoPendente === null && {
                label: isGed ? 'Pedir exclusão' : 'Excluir',
                icon: Trash2,
                tone: 'danger',
                onSelect: () => onOpen('excluir'),
              },
          ]}
        />
      </div>
    </header>
  );
}
