import type { AuditLogDto } from '@/types';

type Dados = Readonly<Record<string, unknown>>;

export interface CampoRegistrado {
  readonly campo: string;
  /** `undefined` = o registro não traz o campo naquele lado; `null` = o campo estava vazio. */
  readonly antes: unknown;
  readonly depois: unknown;
}

const ler = (dados: Dados | null, campo: string): unknown =>
  dados && Object.hasOwn(dados, campo) ? dados[campo] : undefined;

/** Separa o que mudou do que ficou igual. Todo campo gravado sai em um dos dois. */
export function separarAlteracoes({ dadosAnteriores, dadosNovos }: Pick<AuditLogDto, 'dadosAnteriores' | 'dadosNovos'>): {
  readonly alterados: readonly CampoRegistrado[];
  readonly iguais: readonly CampoRegistrado[];
} {
  const nomes = new Set([...Object.keys(dadosAnteriores ?? {}), ...Object.keys(dadosNovos ?? {})]);
  const campos = [...nomes].map((campo) => ({
    campo,
    antes: ler(dadosAnteriores, campo),
    depois: ler(dadosNovos, campo),
  }));
  const mudou = ({ antes, depois }: CampoRegistrado) => JSON.stringify(antes) !== JSON.stringify(depois);
  return { alterados: campos.filter(mudou), iguais: campos.filter((campo) => !mudou(campo)) };
}
