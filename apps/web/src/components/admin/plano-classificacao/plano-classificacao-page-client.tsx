'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ClasseDto } from '@/types';
import { useClasses, useDeleteClasse } from '@/hooks/use-classes';
import { FROM_TABLET, useMediaQuery } from '@/hooks/use-media-query';
import { usePermissions } from '@/hooks/use-permissions';
import { rotuloClasse } from '@/lib/classes';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Spinner } from '@/components/ui/spinner';
import { BUTTON_PRIMARY_CLASS } from '@/components/ui/form-styles';
import { ArvoreDoPlano } from './arvore-do-plano';
import { ClasseEdicao, type EstadoDaEdicao } from './classe-edicao';
import { ClasseFormDialog } from './classe-form-dialog';
import { ClasseLeitura, PAINEL } from './classe-painel';
import { usePlanoVocabulario } from './plano-vocabulario';
import { useArvoreClasses } from './use-arvore-classes';

const NENHUMA: readonly ClasseDto[] = [];

/** Permissão que a API exige para criar, editar e remover; o nome legado é mantido (ADR 0003). */
export const PERMISSAO_GERIR_PLANO = 'DOCUMENT_SERIES_MANAGE';

/** Plano de Classificação no GED; no RED, a mesma tela se chama Categorias. */
export function PlanoClassificacaoPageClient() {
  const t = usePlanoVocabulario();
  const router = useRouter();
  const { data, isLoading, isError } = useClasses();
  const classes = data ?? NENHUMA;
  const podeEditar = usePermissions().hasPermission(PERMISSAO_GERIR_PLANO);
  const aoLado = useMediaQuery(FROM_TABLET);
  const arvore = useArvoreClasses(classes);
  const remove = useDeleteClasse();

  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [janela, setJanela] = useState<'criar' | 'remover' | null>(null);
  const [edicao, setEdicao] = useState<EstadoDaEdicao>('limpo');
  /** O que fazer se a pessoa aceitar perder o que digitou. */
  const [aoDescartar, setAoDescartar] = useState<{ readonly seguir: () => void } | null>(null);
  const [foco, setFoco] = useState<{ readonly id: string } | null>(null);
  const selecionada = classes.find((c) => c.id === selecionadaId) ?? null;

  function selecionar(id: string): void {
    if (id === selecionadaId || edicao === 'salvando') return;
    if (edicao === 'limpo') setSelecionadaId(id);
    else setAoDescartar({ seguir: () => setSelecionadaId(id) });
  }

  function mostrarCriada(criada: ClasseDto): void {
    arvore.revelarDentroDe(criada.classeMaeId);
    setFoco({ id: criada.id });
    // No celular o painel cobriria a árvore; com alterações por salvar, ele fica como está.
    if (aoLado && edicao === 'limpo') setSelecionadaId(criada.id);
  }

  function remover(classe: ClasseDto): void {
    const indice = arvore.visiveis.findIndex((no) => no.classe.id === classe.id);
    const vizinha = arvore.visiveis[indice + 1] ?? arvore.visiveis[indice - 1];
    remove.mutate(classe.id, {
      onSuccess: () => {
        setJanela(null);
        setSelecionadaId(null);
        if (vizinha) setFoco({ id: vizinha.classe.id });
      },
    });
  }

  return (
    // Sem rolagem própria: o painel fica à vista enquanto a árvore rola com a página.
    <main className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold text-foreground">{t.titulo}</h2>
          <p className="text-muted-foreground">{t.descricao}</p>
        </div>
        {podeEditar && (
          <button type="button" onClick={() => setJanela('criar')} className={`${BUTTON_PRIMARY_CLASS} min-h-11 shrink-0`}>
            {t.nova}
          </button>
        )}
      </div>

      {isLoading && <Spinner />}
      {isError && <p role="alert" className="text-sm text-danger">{t.erro}</p>}
      {data && data.length === 0 && <EmptyState title={t.vazio} />}

      {classes.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ArvoreDoPlano arvore={arvore} selecionadaId={selecionadaId} pedidoDeFoco={foco} onSelecionar={selecionar} />
          {!selecionada && (
            <p className={`${PAINEL} p-6 text-sm text-muted-foreground max-md:hidden`}>{t.selecione}</p>
          )}
          {selecionada && podeEditar && (
            <ClasseEdicao
              key={selecionada.id}
              classe={selecionada}
              classes={classes}
              aoLado={aoLado}
              onEstado={setEdicao}
              onSalva={(dados) => {
                if (dados.classeMaeId !== (selecionada.classeMaeId ?? '')) arvore.revelarDentroDe(dados.classeMaeId || null);
                if (!aoLado) setSelecionadaId(null);
              }}
              onRemover={() => setJanela('remover')}
              onClose={() => setSelecionadaId(null)}
              onSairPara={(href) => setAoDescartar({ seguir: () => router.push(href) })}
            />
          )}
          {selecionada && !podeEditar && (
            <ClasseLeitura
              classe={selecionada}
              classes={classes}
              aoLado={aoLado}
              onClose={() => setSelecionadaId(null)}
            />
          )}
        </div>
      )}

      {janela === 'criar' && (
        <ClasseFormDialog classes={classes} onClose={() => setJanela(null)} onCriada={mostrarCriada} />
      )}
      {janela === 'remover' && selecionada && (
        <ConfirmDialog
          title={t.remover}
          description={`Remover ${rotuloClasse(selecionada)}? ${t.soRemove}`}
          confirmLabel="Remover"
          pendingLabel="Removendo…"
          tone="danger"
          isPending={remove.isPending}
          onConfirm={() => remover(selecionada)}
          onCancel={() => setJanela(null)}
        />
      )}
      {aoDescartar && (
        <ConfirmDialog
          title="Descartar alterações?"
          description="O que você mudou ainda não foi salvo e será perdido."
          confirmLabel="Descartar"
          pendingLabel="Descartando…"
          cancelLabel="Continuar editando"
          tone="danger"
          isPending={false}
          onConfirm={() => {
            aoDescartar.seguir();
            setAoDescartar(null);
          }}
          onCancel={() => setAoDescartar(null)}
        />
      )}
    </main>
  );
}
