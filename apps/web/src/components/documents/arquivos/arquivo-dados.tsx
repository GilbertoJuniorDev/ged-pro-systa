'use client';

import type { ReactNode } from 'react';
import type { ArquivoDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useExplorerParams } from '@/hooks/use-explorer-params';
import { arquivoEhDoDepartamento } from '@/lib/arquivos';
import { SUPORTE_ARQUIVO_LABEL } from '@/lib/enderecamento';
import { formatarDataCivil } from '@/lib/utils';
import { ActionMenu } from '@/components/ui/action-menu';
import { ArquivoStatusBadge } from '../arquivo-status-badge';
import { DepartamentosAdicionaisLista } from '../departamentos-adicionais-lista';
import { LocalDoArquivo } from '../local-do-arquivo';
import { NivelAcessoBadge } from '../nivel-acesso-badge';
import { useArquivoAcoes } from './use-arquivo-acoes';

const dia = (instante: string | null): string =>
  instante === null ? '—' : new Date(instante).toLocaleDateString('pt-BR');

function Campo({ nome, children }: { readonly nome: string; readonly children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{nome}</dt>
      <dd className="mt-0.5 text-sm wrap-anywhere text-foreground">{children}</dd>
    </div>
  );
}

/** Os dados do Arquivo aberto no Acervo e os atos sobre ele. */
export function ArquivoDados({ arquivo }: { readonly arquivo: ArquivoDto }) {
  const { setParams } = useExplorerParams();
  const { departmentId = '' } = useActiveDepartment();
  const { acoes, janela } = useArquivoAcoes({
    onRemovido: () => setParams({ arquivo: undefined, page: undefined }),
  });

  return (
    <>
      <section
        aria-label="Dados do arquivo"
        className="mb-6 rounded-card border border-border glass p-4 sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-h-11 flex-wrap items-center gap-2">
              <ArquivoStatusBadge status={arquivo.status} />
              <NivelAcessoBadge nivel={arquivo.nivelAcesso} />
            </div>
            {arquivo.descricao && (
              <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">{arquivo.descricao}</p>
            )}
          </div>
          <ActionMenu target={arquivo.nome} actions={acoes(arquivo)} />
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4 md:grid-cols-3 xl:grid-cols-5">
          <Campo nome="Departamento (dono)">{arquivo.departamentoNome}</Campo>
          {arquivo.departamentosAdicionais.length > 0 && (
            <Campo nome="Departamentos adicionais">
              <DepartamentosAdicionaisLista adicionais={arquivo.departamentosAdicionais} />
            </Campo>
          )}
          <Campo nome="Localização física">
            <LocalDoArquivo arquivo={arquivo} />
          </Campo>
          <Campo nome="Suporte">{SUPORTE_ARQUIVO_LABEL[arquivo.suporte]}</Campo>
          <Campo nome="Responsável">{arquivo.responsavel?.nome ?? '—'}</Campo>
          {/* Contados no Departamento ativo: num Arquivo que não é dele, seria sempre zero. */}
          {arquivoEhDoDepartamento(arquivo, departmentId) && <Campo nome="Dossiês">{arquivo.dossiesCount}</Campo>}
          <Campo nome="Data de abertura">{formatarDataCivil(arquivo.dataAbertura)}</Campo>
          <Campo nome="Encerrado em">{dia(arquivo.dataEncerramento)}</Campo>
          <Campo nome="Criado em">{dia(arquivo.createdAt)}</Campo>
          <Campo nome="Atualizado em">{dia(arquivo.updatedAt)}</Campo>
        </dl>
      </section>
      {janela}
    </>
  );
}
