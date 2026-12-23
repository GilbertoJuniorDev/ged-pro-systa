import { ApiError } from './api-client';

// Um id malformado no endereço dá 400, e um item na Lixeira ou fora do acesso do usuário, 404.
const RESPOSTAS: readonly number[] = [400, 404];

/** Se a API recusou abrir o item do endereço porque, para este usuário, ele não existe. */
export function naoExiste(error: unknown): boolean {
  return error instanceof ApiError && RESPOSTAS.includes(error.statusCode);
}
