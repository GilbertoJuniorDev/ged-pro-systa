'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck, FileStack, FolderTree } from 'lucide-react';
import type { DocumentDto } from '@/types';
import { useDownloadDocument } from '@/hooks/use-documents';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { usePermissions } from '@/hooks/use-permissions';
import { useModoUso } from '@/hooks/use-modo-uso';
import { ListTable } from '@/components/ui/list-table';
import { formatBytes } from '@/lib/utils';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { podeDarClasse, rotuloAlterarClassificacao, soMudaAClasse } from '../atos-de-classificacao';
import { ClassificarDialog } from '../classificar-dialog';
import { ClassificarNaLinha } from '../classificar-na-linha';
import { EditDocumentClassificationDialog } from '../edit-document-classification-dialog';
import { EnviarParaAvaliacaoDialog } from '../enviar-para-avaliacao-dialog';
import { ExcluirDocumentoDialog } from '../excluir-documento-dialog';
import { ExclusaoPendenteBadge } from '../exclusao-pendente-badge';
import { FaseBadge } from '../fase-badge';
import { NivelAcessoBadge } from '../nivel-acesso-badge';
import { rowActions } from '../row-actions';
import { CompartilhadoBadge } from '../compartilhado-badge';
import { SemDepartamentoBadge } from '../sem-departamento-badge';
import { SituacaoBadge } from '../situacao-badge';
import { ValidadeDoDocumento } from '../validade-do-documento';

type Janela = 'classificar' | 'editar' | 'excluir' | 'avaliar';

interface Props {
  readonly label: string;
  /** `undefined` = carregando. */
  readonly documents: readonly DocumentDto[] | undefined;
  readonly error?: string | false;
  readonly showDossieColumn?: boolean;
  /** No RED: se a Classe, como "Categoria", é usada. No GED a coluna existe sempre. */
  readonly usaClasse?: boolean;
  readonly emptyTitle: string;
  readonly emptySuggestions?: readonly string[];
}

/** O vencido leva à Avaliação; o que já foi recolhido não tem mais o que decidir. */
const podeEnviarParaAvaliacao = ({ vencido, fase, acoes }: DocumentDto): boolean =>
  vencido && fase !== 'PERMANENTE' && acoes.includes('TRANSFERIR_RECOLHER');

const avulsoSemClasse = (doc: DocumentDto): boolean => doc.dossieId === null && doc.classe === null;

export function DocumentsTable({
  label,
  documents,
  error,
  showDossieColumn = false,
  usaClasse = false,
  emptyTitle,
  emptySuggestions,
}: Props) {
  const { hrefFor } = useExplorerParams();
  const downloadDocument = useDownloadDocument();
  const { temNoDepartamento } = usePermissions();
  const { isGed } = useModoUso();
  const [janela, setJanela] = useState<{ readonly tipo: Janela; readonly doc: DocumentDto } | null>(null);
  const fechar = () => setJanela(null);

  return (
    <>
      <ListTable
        label={label}
        columns={[
          {
            header: 'Nome',
            cell: (doc) => doc.nome,
            note: (doc) => (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground tabular-nums">{doc.numeroProtocolo}</span>
                {doc.departamentoId === null && <SemDepartamentoBadge />}
                {doc.compartilhadoPor && <CompartilhadoBadge por={doc.compartilhadoPor} />}
                {doc.exclusaoPendente && <ExclusaoPendenteBadge document={doc} />}
              </span>
            ),
          },
          showDossieColumn && {
            header: 'Dossiê',
            cell: (doc) =>
              doc.dossie ? (
                <Link
                  href={hrefFor({ arquivo: undefined, dossie: doc.dossie.id, page: undefined })}
                  className="inline-flex items-center rounded-sm text-primary transition-colors hover:text-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                >
                  {doc.dossie.nome}
                </Link>
              ) : doc.dossieId === null ? (
                'Avulso'
              ) : (
                'Em dossiê'
              ),
          },
          (isGed || usaClasse) && {
            header: isGed ? 'Classe' : 'Categoria',
            cell: (doc) => (doc.classe || isGed ? rotuloClasseDoDocumento(doc) : 'Sem categoria'),
            note: (doc) =>
              isGed &&
              avulsoSemClasse(doc) &&
              doc.fase === 'CORRENTE' &&
              podeDarClasse(doc, temNoDepartamento('PROTOCOLAR')) && (
                <ClassificarNaLinha
                  nome={doc.nome}
                  onClassificar={() => setJanela({ tipo: 'classificar', doc })}
                />
              ),
          },
          { header: 'Nível de acesso', cell: (doc) => <NivelAcessoBadge nivel={doc.nivelAcesso} /> },
          isGed
            ? { header: 'Fase', cell: (doc) => doc.fase && <FaseBadge fase={doc.fase} /> }
            : { header: 'Situação', cell: (doc) => doc.situacao && <SituacaoBadge situacao={doc.situacao} /> },
          { header: 'Validade', cell: (doc) => <ValidadeDoDocumento documento={doc} /> },
          {
            header: 'Tamanho',
            cell: (doc) => formatBytes(doc.arquivoTamanho),
            align: 'right',
            className: 'whitespace-nowrap tabular-nums',
          },
        ]}
        rows={documents}
        rowKey={(doc) => doc.id}
        rowLabel={(doc) => doc.nome}
        error={error}
        empty={{
          icon: <FileStack className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: emptyTitle,
          suggestions: emptySuggestions,
        }}
        rowHref={(doc) => `/documents/${doc.id}`}
        // No compartilhado, a Classe está pendente no departamento dono, não aqui.
        isHighlighted={(doc) => isGed && avulsoSemClasse(doc) && !doc.compartilhadoPor}
        actions={(doc) =>
          rowActions({
            abrir: `/documents/${doc.id}`,
            baixar: doc.acoes.includes('BAIXAR') &&
              (() => downloadDocument.mutate({ id: doc.id, filename: doc.arquivoNome })),
            editar: doc.acoes.includes('EDITAR_DOCUMENTOS') && (() => setJanela({ tipo: 'editar', doc })),
            outras: [
              soMudaAClasse(doc) && {
                label: rotuloAlterarClassificacao(doc, isGed),
                icon: FolderTree,
                onSelect: () => setJanela({ tipo: 'editar', doc }),
              },
              isGed &&
                podeEnviarParaAvaliacao(doc) && {
                  label: 'Enviar para avaliação',
                  icon: ClipboardCheck,
                  onSelect: () => setJanela({ tipo: 'avaliar', doc }),
                },
            ],
            // No GED a exclusão direta não existe: o menu pede a exclusão, que outro usuário aprova.
            excluir: doc.acoes.includes('EXCLUIR') &&
              !doc.exclusaoPendente && {
                label: isGed ? 'Pedir exclusão' : 'Excluir',
                onSelect: () => setJanela({ tipo: 'excluir', doc }),
              },
          })
        }
      />

      {janela?.tipo === 'excluir' && <ExcluirDocumentoDialog documento={janela.doc} onClose={fechar} />}
      {janela?.tipo === 'avaliar' && <EnviarParaAvaliacaoDialog documento={janela.doc} onClose={fechar} />}
      {janela?.tipo === 'editar' && (
        <EditDocumentClassificationDialog document={janela.doc} onClose={fechar} />
      )}
      {janela?.tipo === 'classificar' && (
        <ClassificarDialog
          item={{
            tipo: 'documento',
            id: janela.doc.id,
            nome: janela.doc.nome,
            departamentoId: janela.doc.departamentoId,
          }}
          onClose={fechar}
        />
      )}
    </>
  );
}
