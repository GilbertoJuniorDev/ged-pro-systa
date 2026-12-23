/** O que a API responde sobre uma Classe, dito com as palavras do RED. */
const NO_RED: Readonly<Record<string, string>> = {
  'Já existe uma Classe com este código no Plano de Classificação': 'Já existe uma categoria com este código.',
  'Classe não encontrada': 'Categoria não encontrada.',
  'Classe mãe não encontrada': 'A categoria superior não existe mais.',
  'Referência circular no Plano de Classificação': 'Uma categoria não pode ficar dentro dela mesma.',
  'A Classe mãe tem Temporalidade; só Classe folha pode ter Temporalidade':
    'A categoria superior guarda registros do modo GED e não pode ter subcategorias.',
  'Não é possível remover: a Classe tem Classes filhas': 'Não é possível remover: a categoria tem subcategorias.',
  'Não é possível remover: a Classe tem Temporalidade publicada':
    'Não é possível remover: a categoria guarda registros do modo GED.',
  'Não é possível remover: existem Dossiês ou Documentos nesta Classe':
    'Não é possível remover: existem Dossiês ou Documentos nesta categoria.',
};

const TERMO_DO_GED = /Classe|Temporalidade|Plano de Classificação/;

/** A mensagem para o RED; uma recusa desconhecida com termos do GED vira `padrao`. */
export function recusaNoRed(mensagem: string, padrao: string): string {
  return NO_RED[mensagem] ?? (TERMO_DO_GED.test(mensagem) ? padrao : mensagem);
}
