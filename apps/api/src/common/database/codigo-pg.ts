import { QueryFailedError } from 'typeorm';

/** Recusas do Postgres que a aplicação traduz (SQLSTATE). */
export const VIOLACAO_DE_UNICIDADE = '23505';
/** Num INSERT ou UPDATE, a referência não existe; num DELETE, o item está em uso. */
export const VIOLACAO_DE_CHAVE_ESTRANGEIRA = '23503';
/** Duas transações esperavam uma pela outra, e o banco desfez esta. */
export const TRAVAS_CRUZADAS = '40P01';
/** Nosso, dos gatilhos em `documents` e `dossies`: o item está numa Listagem de eliminação em andamento. */
export const ITEM_EM_LISTAGEM = 'LE001';

/** Um campo de texto do erro do driver, venha ele embrulhado pelo TypeORM ou não. */
export function campoPg(erro: unknown, campo: 'code' | 'detail'): string | undefined {
  const doDriver: unknown = erro instanceof QueryFailedError ? erro.driverError : erro;
  if (typeof doDriver !== 'object' || doDriver === null) return undefined;
  const valor: unknown = Reflect.get(doDriver, campo);
  return typeof valor === 'string' ? valor : undefined;
}

export const codigoPg = (erro: unknown): string | undefined => campoPg(erro, 'code');
