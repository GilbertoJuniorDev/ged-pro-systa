'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FolderOpen, Lock, LockOpen } from 'lucide-react';
import { DOSSIE_STATUS, type DossieDto } from '@/types';
import { useClasses } from '@/hooks/use-classes';
import { useDeleteDossie } from '@/hooks/use-dossies';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useModoUso } from '@/hooks/use-modo-uso';
import { tituloDoArquivo } from '@/lib/arquivos';
import { rotuloClassePorId } from '@/lib/classes';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { ClassificarDialog } from '../classificar-dialog';
import { ClassificarNaLinha } from '../classificar-na-linha';
import { DossieEncerramentoDialog } from '../dossie-encerramento-dialog';
import { DossieStatusBadge } from '../dossie-status-badge';
import { EditDossieDialog } from '../edit-dossie-dialog';
import { rowActions } from '../row-actions';

type Janela = 'classificar' | 'editar' | 'encerramento' | 'remover';

interface Props {
  readonly label: string;
  /** `undefined` = carregando. */
  readonly dossies: readonly DossieDto[] | undefined;
  readonly error?: string | false;
  readonly showArquivoColumn?: boolean;
  /** No RED: se a Classe, como "Categoria", é usada. No GED a coluna existe sempre. */
  readonly usaClasse?: boolean;
  readonly emptyTitle: string;
  readonly emptySuggestions?: readonly string[];
}

/** Quem não gerencia os Dossiês abre a edição só com a Classe, num aberto, ou o Nível de acesso. */
const podeEditar = ({ acoes, status }: DossieDto): boolean =>
  acoes.includes('GERENCIAR_DOSSIES') ||
  acoes.includes('GERENCIAR_NIVEL_ACESSO') ||
  (acoes.includes('CLASSIFICAR') && status === DOSSIE_STATUS.ABERTO);

const avulsoSemClasse = (d: DossieDto): boolean => d.arquivoId === null && d.classeId === null;

/** Tabela de Dossiês do Acervo: na aba Dossiês, em Avulsos e dentro de um Arquivo. */
export function DossiesTable({
  label,
  dossies,
  error,
  showArquivoColumn = false,
  usaClasse = false,
  emptyTitle,
  emptySuggestions,
}: Props) {
  const { hrefFor } = useExplorerParams();
  const { isGed } = useModoUso();
  const { data: classes } = useClasses();
  const [janela, setJanela] = useState<{ readonly tipo: Janela; readonly dossie: DossieDto } | null>(null);

  const abrir = (d: DossieDto) => hrefFor({ dossie: d.id, page: undefined });

  return (
    <>
      <ListTable
        label={label}
        columns={[
          {
            header: 'Nome',
            cell: (d) => d.nome,
            note: (d) =>
              d.descricao && (
                <span className="line-clamp-2 text-xs text-muted-foreground md:max-w-xs">{d.descricao}</span>
              ),
          },
          (isGed || usaClasse) && {
            header: isGed ? 'Classe' : 'Categoria',
            cell: (d) => (d.classeId || isGed ? rotuloClassePorId(classes, d.classeId) : 'Sem categoria'),
            // A API só classifica Dossiê aberto.
            note: (d) =>
              isGed &&
              avulsoSemClasse(d) &&
              d.status === DOSSIE_STATUS.ABERTO &&
              d.acoes.includes('CLASSIFICAR') && (
                <ClassificarNaLinha
                  nome={d.nome}
                  onClassificar={() => setJanela({ tipo: 'classificar', dossie: d })}
                />
              ),
          },
          showArquivoColumn && {
            header: 'Arquivo',
            cell: (d) =>
              d.arquivo ? (
                <Link
                  href={hrefFor({ arquivo: d.arquivo.id, page: undefined })}
                  className="inline-flex items-center rounded-sm text-primary transition-colors hover:text-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                >
                  {tituloDoArquivo(d.arquivo)}
                </Link>
              ) : d.arquivoId === null ? (
                'Avulso'
              ) : (
                'Em arquivo'
              ),
          },
          { header: 'Status', cell: (d) => <DossieStatusBadge status={d.status} /> },
          { header: 'Documentos', cell: (d) => d.documentsCount, align: 'right', className: 'tabular-nums' },
        ]}
        rows={dossies}
        rowKey={(d) => d.id}
        rowLabel={(d) => d.nome}
        error={error}
        empty={{
          icon: <FolderOpen className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: emptyTitle,
          suggestions: emptySuggestions,
        }}
        rowHref={abrir}
        isHighlighted={(d) => isGed && avulsoSemClasse(d)}
        actions={(d) => {
          const podeGerir = d.acoes.includes('GERENCIAR_DOSSIES');
          return rowActions({
            abrir: abrir(d),
            editar: podeEditar(d) && (() => setJanela({ tipo: 'editar', dossie: d })),
            outras: [
              podeGerir && {
                label: d.status === DOSSIE_STATUS.ENCERRADO ? 'Reabrir' : 'Encerrar',
                icon: d.status === DOSSIE_STATUS.ENCERRADO ? LockOpen : Lock,
                onSelect: () => setJanela({ tipo: 'encerramento', dossie: d }),
              },
            ],
            excluir: podeGerir && {
              label: 'Remover',
              onSelect: () => setJanela({ tipo: 'remover', dossie: d }),
            },
          });
        }}
      />
      {janela && <DossieJanela {...janela} onClose={() => setJanela(null)} />}
    </>
  );
}

interface DossieJanelaProps {
  readonly tipo: Janela;
  readonly dossie: DossieDto;
  readonly onClose: () => void;
}

function DossieJanela({ tipo, dossie, onClose }: DossieJanelaProps) {
  const remover = useDeleteDossie();
  switch (tipo) {
    case 'classificar': {
      const { id, nome, departamentoId } = dossie;
      return <ClassificarDialog item={{ tipo: 'dossie', id, nome, departamentoId }} onClose={onClose} />;
    }
    case 'editar':
      return <EditDossieDialog dossie={dossie} onClose={onClose} />;
    case 'encerramento':
      return <DossieEncerramentoDialog dossie={dossie} onClose={onClose} />;
    case 'remover':
      return (
        <ConfirmDialog
          title="Remover dossiê?"
          description={`O dossiê "${dossie.nome}" será removido permanentemente.`}
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={remover.isPending}
          onConfirm={() => remover.mutate(dossie.id, { onSuccess: onClose })}
          onCancel={onClose}
        />
      );
  }
}
