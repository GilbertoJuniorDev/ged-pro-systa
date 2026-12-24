import type { ClasseDto } from '@/types';
import { normalizeText } from '@/lib/utils';
import { rotuloClasse } from '@/lib/classes';

export interface NoArvore {
  readonly classe: ClasseDto;
  /** 0 = raiz. */
  readonly nivel: number;
  /** A Classe logo acima na árvore; `null` na raiz ou quando a mãe não veio na lista. */
  readonly maeId: string | null;
  readonly temFilhas: boolean;
  /** Lugar entre as irmãs, a partir de 1, e quantas são. */
  readonly posicao: number;
  readonly irmas: number;
}

/**
 * O plano em pré-ordem: cada mãe seguida das filhas, por código. Classe cuja mãe não veio na
 * lista (fora do acesso do usuário) aparece na raiz.
 */
export function montarArvore(classes: readonly ClasseDto[]): NoArvore[] {
  const ids = new Set(classes.map((c) => c.id));
  const filhasPorMae = new Map<string | null, ClasseDto[]>();
  for (const classe of classes) {
    const mae = classe.classeMaeId && ids.has(classe.classeMaeId) ? classe.classeMaeId : null;
    const irmas = filhasPorMae.get(mae);
    if (irmas) irmas.push(classe);
    else filhasPorMae.set(mae, [classe]);
  }

  const resultado: NoArvore[] = [];
  const visitar = (maeId: string | null, nivel: number): void => {
    const filhas = (filhasPorMae.get(maeId) ?? []).sort((a, b) =>
      a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }),
    );
    filhas.forEach((classe, indice) => {
      const temFilhas = filhasPorMae.has(classe.id);
      resultado.push({ classe, nivel, maeId, temFilhas, posicao: indice + 1, irmas: filhas.length });
      visitar(classe.id, nivel + 1);
    });
  };
  visitar(null, 0);
  return resultado;
}

/** As Classes acima desta, da mais próxima à raiz. */
export function ancestrais(nos: readonly NoArvore[], id: string): string[] {
  const maePorId = new Map(nos.map((no) => [no.classe.id, no.maeId]));
  const resultado: string[] = [];
  for (let mae = maePorId.get(id); mae; mae = maePorId.get(mae)) resultado.push(mae);
  return resultado;
}

/** A Classe e tudo o que está abaixo dela. */
export function comDescendentes(nos: readonly NoArvore[], id: string): ReadonlySet<string> {
  const resultado = new Set([id]);
  for (const { classe, maeId } of nos) if (maeId && resultado.has(maeId)) resultado.add(classe.id);
  return resultado;
}

/** Só o que aparece com estas Classes expandidas. */
export function nosVisiveis(nos: readonly NoArvore[], abertas: ReadonlySet<string>): NoArvore[] {
  const visiveis = new Set<string>();
  return nos.filter(({ classe, maeId }) => {
    const aparece = maeId === null || (visiveis.has(maeId) && abertas.has(maeId));
    if (aparece) visiveis.add(classe.id);
    return aparece;
  });
}

/** Se o código ou o nome contém o texto, sem diferenciar acentos nem maiúsculas. */
export function casaComBusca(classe: ClasseDto, busca: string): boolean {
  return normalizeText(rotuloClasse(classe)).includes(normalizeText(busca));
}

/** As Classes que casam com a busca, e a árvore só com elas e os níveis acima. */
export function buscarNaArvore(
  classes: readonly ClasseDto[],
  nos: readonly NoArvore[],
  busca: string,
): { readonly achadas: ReadonlySet<string>; readonly nos: readonly NoArvore[] } {
  const achadas = new Set(classes.filter((c) => casaComBusca(c, busca)).map((c) => c.id));
  const manter = new Set(achadas);
  // De baixo para cima: a mãe entra depois da filha e leva a própria mãe.
  for (const { classe, maeId } of [...nos].reverse()) {
    if (maeId && manter.has(classe.id)) manter.add(maeId);
  }
  return { achadas, nos: montarArvore(classes.filter((c) => manter.has(c.id))) };
}
