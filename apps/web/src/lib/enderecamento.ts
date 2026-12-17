import type { EnderecamentoDto, NivelEnderecamento, SuporteArquivo } from '@/types';
import type { ComboboxOption } from '@/components/ui/combobox';

// Do nível mais externo para o mais interno (a API valida a mesma ordem).
const ORDEM_DOS_NIVEIS: readonly NivelEnderecamento[] = ['PREDIO', 'SALA', 'ESTANTE', 'PRATELEIRA', 'CAIXA'];

export const NIVEL_ENDERECAMENTO_LABEL: Record<NivelEnderecamento, string> = {
  PREDIO: 'Prédio',
  SALA: 'Sala',
  ESTANTE: 'Estante',
  PRATELEIRA: 'Prateleira',
  CAIXA: 'Caixa',
};

export const SUPORTE_ARQUIVO_LABEL: Record<SuporteArquivo, string> = {
  FISICO: 'Físico',
  DIGITAL: 'Digital',
  HIBRIDO: 'Híbrido',
};

export interface LocalNaArvore {
  readonly local: EnderecamentoDto;
  readonly profundidade: number;
}

// Pré-ordem (local seguido dos sublocais), irmãos por nome. Local cujo pai não veio na
// lista é tratado como raiz.
export function montarArvoreEnderecamento(locais: readonly EnderecamentoDto[]): LocalNaArvore[] {
  const ids = new Set(locais.map((l) => l.id));
  const filhosPorPai = new Map<string | null, EnderecamentoDto[]>();
  for (const local of locais) {
    const pai = local.paiId && ids.has(local.paiId) ? local.paiId : null;
    filhosPorPai.set(pai, [...(filhosPorPai.get(pai) ?? []), local]);
  }

  const resultado: LocalNaArvore[] = [];
  const visitar = (paiId: string | null, profundidade: number): void => {
    const filhos = [...(filhosPorPai.get(paiId) ?? [])].sort((a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }),
    );
    for (const local of filhos) {
      resultado.push({ local, profundidade });
      visitar(local.id, profundidade + 1);
    }
  };
  visitar(null, 0);
  return resultado;
}

// "Sede / Sala 2 / Caixa 7"; null sem local ou se o local não está na lista.
export function caminhoDoLocal(id: string | null, locais: readonly EnderecamentoDto[]): string | null {
  if (!id) return null;
  const porId = new Map(locais.map((l) => [l.id, l]));
  const partes: string[] = [];
  let atual = porId.get(id);
  // O limite protege contra dados circulares (a API não os permite).
  while (atual && partes.length <= ORDEM_DOS_NIVEIS.length) {
    partes.unshift(atual.nome);
    atual = atual.paiId ? porId.get(atual.paiId) : undefined;
  }
  return partes.length > 0 ? partes.join(' / ') : null;
}

export function opcoesDeLocal(locais: readonly EnderecamentoDto[]): ComboboxOption[] {
  return montarArvoreEnderecamento(locais).map(({ local }) => ({
    value: local.id,
    label: caminhoDoLocal(local.id, locais) ?? local.nome,
  }));
}

// Níveis que um novo local pode ter sob um local deste nível (null = na raiz).
export function niveisPermitidosSob(nivelDoPai: NivelEnderecamento | null): NivelEnderecamento[] {
  if (nivelDoPai === null) return [...ORDEM_DOS_NIVEIS];
  return ORDEM_DOS_NIVEIS.slice(ORDEM_DOS_NIVEIS.indexOf(nivelDoPai) + 1);
}
