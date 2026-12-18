'use client';

import type { TipoDocumentalDto } from '@/types';

const TH_CLASS = 'px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider';
const ACAO_CLASS =
  'px-3 py-1 text-xs border rounded-lg transition-colors disabled:opacity-50';

interface Props {
  readonly tipos: readonly TipoDocumentalDto[] | undefined;
  readonly isLoading: boolean;
  // Ativar/desativar em andamento: os botões da coluna ficam bloqueados.
  readonly alternandoStatus: boolean;
  readonly onEditar: (tipo: TipoDocumentalDto) => void;
  readonly onAlternarStatus: (tipo: TipoDocumentalDto) => void;
  readonly onExcluir: (tipo: TipoDocumentalDto) => void;
}

/** Tabela dos Tipos documentais com as ações de cada linha. */
export function TiposDocumentaisTable({
  tipos,
  isLoading,
  alternandoStatus,
  onEditar,
  onAlternarStatus,
  onExcluir,
}: Props) {
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-foreground/5">
            <th className={`${TH_CLASS} text-left`}>Nome</th>
            <th className={`${TH_CLASS} text-left`}>Descrição</th>
            <th className={`${TH_CLASS} text-left`}>Status</th>
            <th className={`${TH_CLASS} text-right`}>Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {isLoading ? (
            <tr>
              <td colSpan={4} className="px-4 py-6">
                <div className="h-4 w-1/2 rounded bg-border animate-pulse" />
              </td>
            </tr>
          ) : !tipos || tipos.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                <p>Nenhum Tipo documental cadastrado.</p>
                <p className="text-xs">Cadastre os tipos para que possam ser escolhidos ao Protocolar.</p>
              </td>
            </tr>
          ) : (
            tipos.map((tipo) => (
              <tr key={tipo.id} className="hover:bg-foreground/5 transition-colors">
                <td className="px-4 py-3 text-foreground font-medium">{tipo.nome}</td>
                <td className="px-4 py-3 text-muted-foreground">{tipo.descricao ?? '—'}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ring-1 ring-inset ${
                      tipo.isActive ? 'ring-success/40 text-success' : 'ring-border text-muted-foreground'
                    }`}
                  >
                    {tipo.isActive ? 'Ativo' : 'Inativo'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onEditar(tipo)}
                      className={`${ACAO_CLASS} text-primary hover:text-primary-hover border-primary/40 hover:border-primary`}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={alternandoStatus}
                      onClick={() => onAlternarStatus(tipo)}
                      className={`${ACAO_CLASS} text-muted-foreground hover:text-foreground border-border hover:border-muted-foreground`}
                    >
                      {tipo.isActive ? 'Desativar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onExcluir(tipo)}
                      className={`${ACAO_CLASS} text-danger border-danger/30 hover:border-danger`}
                    >
                      Excluir
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
