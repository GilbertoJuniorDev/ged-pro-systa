'use client';

import { useState } from 'react';
import { MAX_ITENS_POR_LOTE } from '@ged/types';
import { usePermissions } from '@/hooks/use-permissions';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import {
  contarItens,
  itensNaoClassificados,
  useClassificarEmLote,
  useFilaDocumentos,
  useFilaDossies,
} from '@/hooks/use-classificar-documentos';
import { ClassificarDialog, type ItemSemClasse } from '@/components/documents/classificar-dialog';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ListaFila } from './lista-fila';
import { LoteClassificacao } from './lote-classificacao';
import { LoteRecusado } from './lote-recusado';
import { useSelecaoDaFila } from './use-selecao-da-fila';

const LIMIT = 20;

/** Fila Classificar documentos: Dossiês e Documentos avulsos sem Classe (só GED). */
export function FilaClassificarDocumentos() {
  const { temNoDepartamento } = usePermissions();
  if (!temNoDepartamento('CLASSIFICAR')) {
    return <EmptyState title="Você não tem permissão para classificar documentos." />;
  }
  return <Fila />;
}

function Fila() {
  const { departmentId } = useActiveDepartment();
  const nomeDepartamento = useDepartmentName();
  const [paginaDossies, setPaginaDossies] = useState(1);
  const [paginaDocumentos, setPaginaDocumentos] = useState(1);
  const [alvo, setAlvo] = useState<ItemSemClasse | null>(null);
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
  const dossies = useSelecaoDaFila(filaDossies.data?.data ?? []);
  const documentos = useSelecaoDaFila(filaDocumentos.data?.data ?? []);
  const classificar = useClassificarEmLote({ erroNaTela: true });

  const selecao = { dossie: dossies, documento: documentos };
  // Classificados, os Documentos sem departamento entram no Departamento ativo.
  const semDepartamento = documentos.itens.filter((d) => d.departamentoId === null).length;

  function onClassificar(classeId: string) {
    const dossieIds = dossies.ids;
    const documentIds = documentos.ids;
    classificar.mutate(
      {
        classeId,
        dossieIds,
        documentIds,
        ...(semDepartamento > 0 ? { departamentoId: departmentId } : {}),
      },
      {
        // Só o que foi enviado: a seleção pode ter crescido enquanto isso.
        onSuccess: ({ itensNaoClassificados: deFora }) => {
          const classificados = (ids: readonly string[]) => ids.filter((id) => deFora.every((item) => item.id !== id));
          dossies.tirar(classificados(dossieIds));
          documentos.tirar(classificados(documentIds));
        },
      },
    );
  }

  // Os que ficaram de fora continuam na seleção, com o motivo.
  const recusados = classificar.data?.itensNaoClassificados ?? itensNaoClassificados(classificar.error);
  const aindaNaSelecao = recusados.flatMap(({ tipo, id, motivo }) => {
    const item = selecao[tipo].itens.find((escolhido) => escolhido.id === id);
    return item ? [{ id, nome: item.nome, motivo }] : [];
  });
  // Sem eles na seleção, o aviso já não vale.
  const temFalha = aindaNaSelecao.length > 0 || (classificar.error !== null && recusados.length === 0);

  const totalDossies = filaDossies.data?.total;
  const totalDocumentos = filaDocumentos.data?.total;

  return (
    <div className="space-y-8">
      <LoteClassificacao
        quantidade={dossies.ids.length + documentos.ids.length}
        departamentoId={departmentId}
        semDepartamento={semDepartamento}
        limiteExcedido={
          Math.max(dossies.ids.length, documentos.ids.length) > MAX_ITENS_POR_LOTE &&
          `Um lote aceita até ${MAX_ITENS_POR_LOTE} dossiês e ${MAX_ITENS_POR_LOTE} documentos. Diminua a seleção.`
        }
        isPending={classificar.isPending}
        onClassificar={onClassificar}
        falha={
          temFalha && (
            <LoteRecusado
              itens={aindaNaSelecao}
              isParcial={classificar.isSuccess}
              mensagem={classificar.error?.message ?? ''}
              onTirar={() => {
                for (const { tipo, id } of recusados) selecao[tipo].tirar([id]);
              }}
            />
          )
        }
      />
      {totalDossies !== undefined && totalDocumentos !== undefined && totalDossies + totalDocumentos > 0 && (
        <p className="text-sm text-muted-foreground">
          {contarItens(totalDossies, totalDocumentos)} sem Classe em {nomeDepartamento(departmentId ?? null) ?? '—'}
          {totalDossies > 0 && totalDocumentos > 0 && `: ${totalDossies + totalDocumentos} no total`}.
        </p>
      )}
      <ListaFila
        titulo="Dossiês sem Classe"
        rotuloTodos="Selecionar todos os Dossiês"
        vazio="Nenhum Dossiê sem Classe."
        itemLabel={['dossiê', 'dossiês']}
        colunas={[
          { header: 'Nome', cell: ({ nome }) => nome },
          {
            header: 'Documentos',
            cell: ({ documentsCount }) => documentsCount,
            align: 'right',
            className: 'tabular-nums',
          },
        ]}
        pagina={filaDossies.data}
        isError={filaDossies.isError}
        selecionados={dossies.ids}
        onSelecionar={dossies.selecionar}
        onPageChange={setPaginaDossies}
        onClassificar={(dossie) => setAlvo({ ...dossie, tipo: 'dossie' })}
      />
      <ListaFila
        titulo="Documentos avulsos sem Classe"
        rotuloTodos="Selecionar todos os Documentos avulsos"
        vazio="Nenhum Documento avulso sem Classe."
        itemLabel={['documento', 'documentos']}
        colunas={[
          {
            header: 'Nome',
            cell: ({ nome }) => nome,
            note: ({ numeroProtocolo, departamentoId }) => (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground tabular-nums">{numeroProtocolo}</span>
                {departamentoId === null && <SemDepartamentoBadge />}
              </span>
            ),
          },
          {
            header: 'Protocolado em',
            cell: ({ createdAt }) => new Date(createdAt).toLocaleDateString('pt-BR'),
            className: 'tabular-nums',
          },
        ]}
        pagina={filaDocumentos.data}
        isError={filaDocumentos.isError}
        selecionados={documentos.ids}
        onSelecionar={documentos.selecionar}
        onPageChange={setPaginaDocumentos}
        onClassificar={(documento) => setAlvo({ ...documento, tipo: 'documento' })}
      />
      {alvo && (
        <ClassificarDialog
          item={alvo}
          onClassificado={() => selecao[alvo.tipo].tirar([alvo.id])}
          onClose={() => setAlvo(null)}
        />
      )}
    </div>
  );
}
