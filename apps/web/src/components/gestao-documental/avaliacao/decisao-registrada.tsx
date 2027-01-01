import { DECISAO_AVALIACAO, type AvaliacaoDto, type DecisaoAvaliacao } from '@ged/types';
import { dataHoraNoFusoDaInstancia } from '@ged/utils';
import { formatarDataCivil } from '@/lib/utils';

export const DECISAO_ROTULO: Readonly<Record<DecisaoAvaliacao, string>> = {
  [DECISAO_AVALIACAO.ELIMINAR]: 'Eliminar',
  [DECISAO_AVALIACAO.PERMANENTE]: 'Guarda permanente',
  [DECISAO_AVALIACAO.PRORROGAR]: 'Prorrogar',
};

/** "Ana Reis, em 01/03/2026". */
export function QuemEQuando({ nome, instante }: { readonly nome: string | null; readonly instante: string }) {
  const [dia] = dataHoraNoFusoDaInstancia(new Date(instante)).split(',');
  return <span className="block text-xs text-muted-foreground">{`${nome ?? 'Usuário removido'}, em ${dia}`}</span>;
}

/** A decisão que vale para o item, com quem decidiu e por quê. */
export function DecisaoRegistrada({ avaliacao }: { readonly avaliacao: AvaliacaoDto | null }) {
  if (!avaliacao) return <>Aguardando decisão</>;
  const { decisao, prorrogadoAte, justificativa, decididoPorNome, decididoEm } = avaliacao;
  return (
    <div className="space-y-0.5 md:max-w-xs">
      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium text-info ring-1 ring-inset ring-info/40">
        {DECISAO_ROTULO[decisao]}
        {prorrogadoAte && ` até ${formatarDataCivil(prorrogadoAte)}`}
      </span>
      <QuemEQuando nome={decididoPorNome} instante={decididoEm} />
      {justificativa && <p className="text-xs wrap-anywhere">{justificativa}</p>}
    </div>
  );
}
