import type { ClasseDto } from '@/types';

export interface NoArvore {
  readonly classe: ClasseDto;
  readonly nivel: number;
}

// Ordena o plano em pré-ordem (mãe seguida das filhas, por código) com o nível de cada
// Classe. Classes cuja mãe não veio na lista são tratadas como raiz.
export function montarArvore(classes: readonly ClasseDto[]): NoArvore[] {
  const ids = new Set(classes.map((c) => c.id));
  const filhasPorMae = new Map<string | null, ClasseDto[]>();
  for (const classe of classes) {
    const mae = classe.classeMaeId && ids.has(classe.classeMaeId) ? classe.classeMaeId : null;
    filhasPorMae.set(mae, [...(filhasPorMae.get(mae) ?? []), classe]);
  }

  const resultado: NoArvore[] = [];
  const visitar = (maeId: string | null, nivel: number): void => {
    const filhas = [...(filhasPorMae.get(maeId) ?? [])].sort((a, b) =>
      a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }),
    );
    for (const classe of filhas) {
      resultado.push({ classe, nivel });
      visitar(classe.id, nivel + 1);
    }
  };
  visitar(null, 0);
  return resultado;
}
