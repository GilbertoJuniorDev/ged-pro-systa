'use client';

import { useState } from 'react';
import { usePermissions, isFullAccessRole } from '@/hooks/use-permissions';
import { useAuth } from '@/hooks/use-auth';
import { useDepartments } from '@/hooks/use-departments';
import {
  useClassificarEmLote,
  useFilaDocumentos,
  useFilaDossies,
} from '@/hooks/use-classificar-documentos';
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
  const { user } = useAuth();
  const isAdmin = isFullAccessRole(user?.role);
  const { data: departamentos } = useDepartments(isAdmin);
  const [paginaDossies, setPaginaDossies] = useState(1);
  const [paginaDocumentos, setPaginaDocumentos] = useState(1);
  const [dossieIds, setDossieIds] = useState<readonly string[]>([]);
  const [documentIds, setDocumentIds] = useState<readonly string[]>([]);
  const [departamentoId, setDepartamentoId] = useState('');
  const filaDossies = useFilaDossies({ page: paginaDossies, limit: LIMIT });
  const filaDocumentos = useFilaDocumentos({ page: paginaDocumentos, limit: LIMIT });
  const classificar = useClassificarEmLote();

  const listaDepartamentos = isAdmin ? (departamentos ?? []) : (user?.departamentos ?? []);
  const nomeDepartamento = (id: string | null) =>
    id ? (listaDepartamentos.find((d) => d.id === id)?.nome ?? '—') : 'Sem departamento';
  const dossies = filaDossies.data?.data ?? [];
  const documentos = filaDocumentos.data?.data ?? [];

  const selecionados = [
    ...dossies.filter((d) => dossieIds.includes(d.id)),
    ...documentos.filter((d) => documentIds.includes(d.id)),
  ];
  const precisaDepartamento = selecionados.some((item) => item.departamentoId === null);
  const departamentosDoLote = new Set(
    selecionados.map((item) => item.departamentoId ?? departamentoId).filter((id) => id !== ''),
  );
  const departamentoComum =
    departamentosDoLote.size === 1 ? [...departamentosDoLote][0] : undefined;

  function onClassificar(classeId: string) {
    classificar.mutate(
      {
        classeId,
        dossieIds: [...dossieIds],
        documentIds: [...documentIds],
        departamentoId: precisaDepartamento ? departamentoId : undefined,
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
        departamentoComum={departamentoComum}
        precisaDepartamento={precisaDepartamento}
        departamentoOptions={listaDepartamentos.map((d) => ({ value: d.id, label: d.nome }))}
        departamentoId={departamentoId}
        onDepartamentoChange={setDepartamentoId}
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
          departamento: nomeDepartamento(d.departamentoId),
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
