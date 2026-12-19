'use client';

import { useState } from 'react';
import { usePermissions } from '@/hooks/use-permissions';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import {
  useClassificarEmLote,
  useFilaDocumentos,
  useFilaDossies,
} from '@/hooks/use-classificar-documentos';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ListaFila } from './lista-fila';
import { LoteClassificacao } from './lote-classificacao';

const LIMIT = 20;

/** Fila Classificar documentos: Dossiês e Documentos avulsos sem Classe (só GED). */
export function FilaClassificarDocumentos() {
  const { hasPermission } = usePermissions();
  if (!hasPermission('DOCUMENTS_CLASSIFY')) {
    return <EmptyState title="Você não tem permissão para classificar documentos." />;
  }
  return <Fila />;
}

function Fila() {
  const { departmentId } = useActiveDepartment();
  const nomeDepartamento = useDepartmentName();
  const [paginaDossies, setPaginaDossies] = useState(1);
  const [paginaDocumentos, setPaginaDocumentos] = useState(1);
  const [dossieIds, setDossieIds] = useState<readonly string[]>([]);
  const [documentIds, setDocumentIds] = useState<readonly string[]>([]);
  const filaDossies = useFilaDossies({
    departamentoId: departmentId,
    page: paginaDossies,
    limit: LIMIT,
  });
  const filaDocumentos = useFilaDocumentos({
    departamentoId: departmentId,
    incluirSemDepartamento: true,
    page: paginaDocumentos,
    limit: LIMIT,
  });
  const classificar = useClassificarEmLote();

  const dossies = filaDossies.data?.data ?? [];
  const documentos = filaDocumentos.data?.data ?? [];

  // Classificados, os Documentos sem departamento entram no Departamento ativo.
  const semDepartamento = documentos.filter(
    (d) => d.departamentoId === null && documentIds.includes(d.id),
  ).length;

  function onClassificar(classeId: string) {
    classificar.mutate(
      {
        classeId,
        dossieIds: [...dossieIds],
        documentIds: [...documentIds],
        ...(semDepartamento > 0 ? { departamentoId: departmentId } : {}),
      },
      {
        onSuccess: () => {
          setDossieIds([]);
          setDocumentIds([]);
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <LoteClassificacao
        quantidade={dossieIds.length + documentIds.length}
        departamentoId={departmentId}
        semDepartamento={semDepartamento}
        isPending={classificar.isPending}
        onClassificar={onClassificar}
      />
      <ListaFila
        titulo="Dossiês sem Classe"
        rotuloTodos="Selecionar todos os Dossiês"
        vazio="Nenhum Dossiê sem Classe."
        colunaDetalhe="Documentos"
        itemLabel={['dossiê', 'dossiês']}
        itens={dossies.map((d) => ({
          id: d.id,
          nome: d.nome,
          departamento: nomeDepartamento(d.departamentoId),
          detalhe: String(d.documentsCount),
        }))}
        total={filaDossies.data?.total ?? 0}
        page={paginaDossies}
        limit={LIMIT}
        isLoading={filaDossies.isLoading}
        selecionados={dossieIds}
        onSelecionar={setDossieIds}
        onPageChange={(pagina) => {
          setPaginaDossies(pagina);
          setDossieIds([]);
        }}
      />
      <ListaFila
        titulo="Documentos avulsos sem Classe"
        rotuloTodos="Selecionar todos os Documentos avulsos"
        vazio="Nenhum Documento avulso sem Classe."
        colunaDetalhe="Protocolo"
        itemLabel={['documento', 'documentos']}
        itens={documentos.map((d) => ({
          id: d.id,
          nome: d.nome,
          departamento:
            d.departamentoId === null ? (
              <SemDepartamentoBadge />
            ) : (
              nomeDepartamento(d.departamentoId)
            ),
          detalhe: d.numeroProtocolo,
        }))}
        total={filaDocumentos.data?.total ?? 0}
        page={paginaDocumentos}
        limit={LIMIT}
        isLoading={filaDocumentos.isLoading}
        selecionados={documentIds}
        onSelecionar={setDocumentIds}
        onPageChange={(pagina) => {
          setPaginaDocumentos(pagina);
          setDocumentIds([]);
        }}
      />
    </div>
  );
}
