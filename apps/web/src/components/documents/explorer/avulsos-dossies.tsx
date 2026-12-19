'use client';

import { useState } from 'react';
import { FolderOpen, Lock, LockOpen } from 'lucide-react';
import type { DossieDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useClasses } from '@/hooks/use-classes';
import { useDeleteDossie, useDossies } from '@/hooks/use-dossies';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { rotuloClassePorId } from '@/lib/classes';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListTable } from '@/components/ui/list-table';
import { Pagination } from '@/components/ui/pagination';
import { ClassificarDialog } from '../classificar-dialog';
import { ClassificarNaLinha } from '../classificar-na-linha';
import { DossieEncerramentoDialog } from '../dossie-encerramento-acao';
import { DossieStatusBadge } from '../dossie-status-badge';
import { EditDossieDialog } from '../edit-dossie-dialog';
import { rowActions } from '../row-actions';

const PAGE_LIMIT = 20;

type Janela = 'classificar' | 'editar' | 'encerramento' | 'remover';

/** Dossiês fora de qualquer Arquivo, do Departamento ativo. */
export function AvulsosDossies() {
  const { params, setParams, hrefFor } = useExplorerParams();
  const { departmentId: departamentoId } = useActiveDepartment();
  const { hasPermission } = usePermissions();
  const { isGed } = useModoUso();
  const { data: classes } = useClasses();
  const { data, isError } = useDossies({
    departamentoId,
    semArquivo: true,
    search: params.q || undefined,
    page: params.page,
    limit: PAGE_LIMIT,
  });
  // RED: "Categoria" só se algum destes Dossiês, em qualquer página ou busca, tiver Classe.
  const comClasse = useDossies(
    { departamentoId, semArquivo: true, comClasse: true, limit: 1 },
    { enabled: !isGed },
  );
  const deleteDossie = useDeleteDossie();
  const [janela, setJanela] = useState<{ readonly tipo: Janela; readonly dossie: DossieDto } | null>(null);
  const fechar = () => setJanela(null);

  const podeGerir = hasPermission('DOSSIES_MANAGE');
  const podeClassificar = hasPermission('DOCUMENTS_CLASSIFY');
  const abrir = (d: DossieDto) => hrefFor({ arquivo: undefined, dossie: d.id, page: undefined });

  return (
    <>
      <ListTable
        label="Dossiês avulsos"
        columns={[
          { header: 'Nome', cell: (d) => d.nome },
          (isGed || (comClasse.data?.total ?? 0) > 0) && {
            header: isGed ? 'Classe' : 'Categoria',
            cell: (d) => (d.classeId || isGed ? rotuloClassePorId(classes, d.classeId) : 'Sem categoria'),
            // A API só classifica Dossiê aberto.
            note: (d) =>
              isGed &&
              !d.classeId &&
              d.status === 'ABERTO' &&
              podeClassificar && (
                <ClassificarNaLinha
                  nome={d.nome}
                  onClassificar={() => setJanela({ tipo: 'classificar', dossie: d })}
                />
              ),
          },
          { header: 'Status', cell: (d) => <DossieStatusBadge status={d.status} /> },
          { header: 'Documentos', cell: (d) => d.documentsCount, align: 'right', className: 'tabular-nums' },
        ]}
        rows={data?.data}
        rowKey={(d) => d.id}
        rowLabel={(d) => d.nome}
        error={isError && 'Erro ao carregar dossiês.'}
        empty={{
          icon: <FolderOpen className="size-8" strokeWidth={1.5} aria-hidden="true" />,
          title: params.q ? 'Nenhum dossiê avulso encontrado.' : 'Nenhum dossiê avulso.',
          suggestions: params.q ? undefined : ['Todo dossiê cadastrado está vinculado a um arquivo.'],
        }}
        rowHref={abrir}
        isHighlighted={(d) => isGed && !d.classeId}
        actions={(d) =>
          rowActions({
            abrir: abrir(d),
            editar: podeGerir && (() => setJanela({ tipo: 'editar', dossie: d })),
            outras: [
              podeGerir && {
                label: d.status === 'ENCERRADO' ? 'Reabrir' : 'Encerrar',
                icon: d.status === 'ENCERRADO' ? LockOpen : Lock,
                onSelect: () => setJanela({ tipo: 'encerramento', dossie: d }),
              },
            ],
            excluir: podeGerir && {
              label: 'Remover',
              onSelect: () => setJanela({ tipo: 'remover', dossie: d }),
            },
          })
        }
      />

      {data && (
        <Pagination
          total={data.total}
          page={params.page}
          limit={PAGE_LIMIT}
          onPageChange={(p) => setParams({ page: p })}
          itemLabel={['dossiê avulso', 'dossiês avulsos']}
        />
      )}

      {janela?.tipo === 'classificar' && (
        <ClassificarDialog
          item={{
            tipo: 'dossie',
            id: janela.dossie.id,
            nome: janela.dossie.nome,
            departamentoId: janela.dossie.departamentoId,
          }}
          onClose={fechar}
        />
      )}
      {janela?.tipo === 'editar' && <EditDossieDialog dossie={janela.dossie} onClose={fechar} />}
      {janela?.tipo === 'encerramento' && (
        <DossieEncerramentoDialog dossie={janela.dossie} onClose={fechar} />
      )}
      {janela?.tipo === 'remover' && (
        <ConfirmDialog
          title="Remover dossiê?"
          description={`O dossiê "${janela.dossie.nome}" será removido permanentemente.`}
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={deleteDossie.isPending}
          onConfirm={() => deleteDossie.mutate(janela.dossie.id, { onSuccess: fechar })}
          onCancel={fechar}
        />
      )}
    </>
  );
}
