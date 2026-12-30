import { useModoUso } from '@/hooks/use-modo-uso';
import { quantos } from '@/lib/quantos';

const GED = {
  titulo: 'Plano de Classificação',
  descricao: 'Classes que organizam o Acervo pelas funções da empresa.',
  nova: 'Nova Classe',
  remover: 'Remover Classe',
  mae: 'Classe mãe',
  semMae: 'Nenhuma (Classe raiz)',
  valeParaTodos: 'Sem seleção, a Classe vale para todos.',
  vazio: 'Nenhuma Classe cadastrada.',
  nadaEncontrado: 'Nenhuma Classe encontrada.',
  erro: 'Não foi possível carregar o Plano de Classificação.',
  selecione: 'Selecione uma Classe para ver os dados dela.',
  encontradas: (n: number) => quantos(n, 'Classe encontrada', 'Classes encontradas'),
  soRemove: 'Só é possível remover Classe sem filhas, sem Temporalidade e sem itens classificados.',
} as const;

/** No RED a Classe é uma categoria opcional: nada aqui fala de prazos, Fase ou Destinação. */
const RED: { readonly [K in keyof typeof GED]: (typeof GED)[K] extends string ? string : (typeof GED)[K] } = {
  titulo: 'Categorias',
  descricao: 'Categorias opcionais para organizar o Acervo.',
  nova: 'Nova categoria',
  remover: 'Remover categoria',
  mae: 'Categoria superior',
  semMae: 'Nenhuma (primeiro nível)',
  valeParaTodos: 'Sem seleção, a categoria vale para todos.',
  vazio: 'Nenhuma categoria cadastrada.',
  nadaEncontrado: 'Nenhuma categoria encontrada.',
  erro: 'Não foi possível carregar as categorias.',
  selecione: 'Selecione uma categoria para ver os dados dela.',
  encontradas: (n) => quantos(n, 'categoria encontrada', 'categorias encontradas'),
  soRemove: 'Só é possível remover categoria sem subcategorias e sem itens.',
};

export type PlanoVocabulario = typeof RED;

/** Os textos da tela do Plano, que no RED se chama "Categorias". */
export function usePlanoVocabulario(): PlanoVocabulario {
  return useModoUso().isGed ? GED : RED;
}
