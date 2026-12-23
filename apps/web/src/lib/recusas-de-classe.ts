import { RECUSA_DE_CLASSE, type RecusaDeClasse } from '@ged/types';
import { ApiError } from './api-client';

/** Por que a API recusou um ato sobre uma Classe, dito com as palavras do RED. */
const NO_RED: Readonly<Record<RecusaDeClasse, string>> = {
  [RECUSA_DE_CLASSE.CODIGO_DUPLICADO]: 'Já existe uma categoria com este código.',
  [RECUSA_DE_CLASSE.NAO_ENCONTRADA]: 'Categoria não encontrada.',
  [RECUSA_DE_CLASSE.MAE_NAO_ENCONTRADA]: 'A categoria superior não existe mais.',
  [RECUSA_DE_CLASSE.CICLO]: 'Uma categoria não pode ficar dentro dela mesma.',
  [RECUSA_DE_CLASSE.MAE_COM_TEMPORALIDADE]:
    'A categoria superior guarda registros do modo GED e não pode ter subcategorias.',
  [RECUSA_DE_CLASSE.TEM_FILHAS]: 'Não é possível remover: a categoria tem subcategorias.',
  [RECUSA_DE_CLASSE.TEM_TEMPORALIDADE]: 'Não é possível remover: a categoria guarda registros do modo GED.',
  [RECUSA_DE_CLASSE.EM_USO]: 'Não é possível remover: existem Dossiês ou Documentos nesta categoria.',
};

const TERMO_DO_GED = /Classe|Temporalidade|Plano de Classificação/;

function recusaDe(erro: Error): RecusaDeClasse | undefined {
  if (!(erro instanceof ApiError) || typeof erro.details !== 'object' || erro.details === null) return undefined;
  const codigo = 'recusa' in erro.details ? erro.details.recusa : undefined;
  return Object.values(RECUSA_DE_CLASSE).find((recusa) => recusa === codigo);
}

/** A mensagem para o RED; uma recusa desconhecida com termos do GED vira `padrao`. */
export function recusaNoRed(erro: unknown, padrao: string): string {
  if (!(erro instanceof Error)) return padrao;
  const recusa = recusaDe(erro);
  if (recusa) return NO_RED[recusa];
  return TERMO_DO_GED.test(erro.message) ? padrao : erro.message;
}
