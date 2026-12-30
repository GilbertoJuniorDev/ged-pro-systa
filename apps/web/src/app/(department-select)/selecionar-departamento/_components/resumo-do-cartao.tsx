import type { PendenciasDoDepartamentoDto } from '@ged/types';
import { cn } from '@/lib/utils';

/** As pendências de um cartão. `contando` e `indisponivel`: ainda, ou afinal, não se sabe quantas são. */
export type PendenciasDoCartao = PendenciasDoDepartamentoDto | 'contando' | 'indisponivel';

const quantos = (total: number, um: string, varios: string): string =>
  `${total.toLocaleString('pt-BR')} ${total === 1 ? um : varios}`;

/** Nulo: a pessoa não abre nenhuma das listas, e não há o que dizer. */
function textoDasPendencias(pendencias: PendenciasDoCartao): { texto: string; haPendencias: boolean } | null {
  if (pendencias === 'contando') return { texto: 'Contando pendências…', haPendencias: false };
  if (pendencias === 'indisponivel') return { texto: 'Pendências indisponíveis', haPendencias: false };

  const { vencidos, paraClassificar } = pendencias;
  if (vencidos === null && paraClassificar === null) return null;
  const partes = [
    vencidos ? quantos(vencidos, 'documento vencido', 'documentos vencidos') : '',
    paraClassificar ? quantos(paraClassificar, 'item para classificar', 'itens para classificar') : '',
  ].filter(Boolean);
  if (partes.length === 0) return { texto: 'Nenhuma pendência', haPendencias: false };
  return { texto: partes.join(' · '), haPendencias: true };
}

export function PerfilNoCartao({ id, perfil }: { readonly id: string; readonly perfil: string | null }) {
  return (
    <span id={id} className="mt-2 block break-words text-sm text-muted-foreground">
      <span className="sr-only">Perfil: </span>
      {perfil ?? 'Todos os departamentos'}
    </span>
  );
}

export function PendenciasNoCartao({ id, pendencias }: { readonly id: string; readonly pendencias: PendenciasDoCartao }) {
  const resumo = textoDasPendencias(pendencias);

  return (
    <span
      id={id}
      className={cn('mt-1 block text-sm', resumo?.haPendencias ? 'font-medium text-foreground' : 'text-muted-foreground')}
    >
      {resumo?.texto}
    </span>
  );
}
