'use client';

import { useId, useState } from 'react';
import { EXECUCAO_DE_ELIMINACAO_DISPONIVEL, type AcaoNaListagem, type ListagemDto } from '@ged/types';
import { cn } from '@/lib/utils';
import { ConfirmarAtoDialog } from './confirmar-ato-dialog';
import { ExecutarDialog } from './executar-dialog';
import { RecusarListagemDialog } from './recusar-listagem-dialog';

const ROTULO: Readonly<Record<AcaoNaListagem, string>> = {
  APROVAR: 'Aprovar',
  RECUSAR: 'Recusar',
  PUBLICAR_EDITAL: 'Publicar Edital',
  EXECUTAR: 'Executar Eliminação',
  CANCELAR: 'Cancelar Listagem',
};

const COR: Readonly<Record<'primaria' | 'perigo' | 'neutra', string>> = {
  primaria: 'bg-primary text-primary-foreground hover:bg-primary-hover',
  perigo: 'border border-danger/40 text-danger hover:bg-danger/10',
  neutra: 'border border-border text-foreground hover:border-muted-foreground',
};

const corDe = (acao: AcaoNaListagem) =>
  acao === 'EXECUTAR' ? COR.perigo : acao === 'APROVAR' || acao === 'PUBLICAR_EDITAL' ? COR.primaria : COR.neutra;

/** O que a pessoa pode fazer na Listagem agora: só o que a API diz em `acoes`. */
export function AcoesDaListagem({ listagem }: { readonly listagem: ListagemDto }) {
  const avisoId = useId();
  const [aberta, setAberta] = useState<AcaoNaListagem | null>(null);
  const { acoes } = listagem;
  if (acoes.length === 0) return null;

  const execucaoFechada = acoes.includes('EXECUTAR') && !EXECUCAO_DE_ELIMINACAO_DISPONIVEL;
  const fechar = () => setAberta(null);

  return (
    <>
      <div role="group" aria-label="Ações da Listagem" className="flex flex-wrap gap-2">
        {acoes.map((acao) => {
          const fechada = acao === 'EXECUTAR' && execucaoFechada;
          return (
            <button
              key={acao}
              type="button"
              disabled={fechada}
              aria-describedby={fechada ? avisoId : undefined}
              onClick={() => setAberta(acao)}
              className={cn(
                'min-h-11 cursor-pointer rounded-pill px-5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50',
                corDe(acao),
              )}
            >
              {ROTULO[acao]}
            </button>
          );
        })}
      </div>
      {execucaoFechada && (
        <p id={avisoId} className="mt-2 text-sm text-muted-foreground">
          A execução da Eliminação ainda não está disponível nesta versão.
        </p>
      )}

      {aberta === 'RECUSAR' && <RecusarListagemDialog listagem={listagem} onClose={fechar} />}
      {aberta === 'EXECUTAR' && <ExecutarDialog listagem={listagem} onClose={fechar} />}
      {(aberta === 'APROVAR' || aberta === 'PUBLICAR_EDITAL' || aberta === 'CANCELAR') && (
        <ConfirmarAtoDialog acao={aberta} listagem={listagem} onClose={fechar} />
      )}
    </>
  );
}
