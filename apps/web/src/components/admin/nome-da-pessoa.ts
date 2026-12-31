import { z } from 'zod';
import { NOME_PESSOA_MAX } from '@ged/types';

export const NOME_LONGO_DEMAIS = `O nome completo pode ter até ${NOME_PESSOA_MAX} caracteres`;

/**
 * O nome de uma pessoa num formulário de edição. Um nome antigo maior que o limite não impede de
 * salvar o resto: só um nome mudado é cobrado, e `nomeAEnviar` deixa o antigo fora do pedido.
 */
export const nomeEditadoSchema = (atual: string, curto = 'Nome deve ter ao menos 2 caracteres') =>
  z
    .string()
    .min(2, curto)
    .refine((nome) => nome === atual || nome.length <= NOME_PESSOA_MAX, NOME_LONGO_DEMAIS);

/** O que vai no pedido: um nome acima do limite só pode ser o antigo, sem mudança. */
export const nomeAEnviar = (nome: string) => (nome.length > NOME_PESSOA_MAX ? undefined : nome);
