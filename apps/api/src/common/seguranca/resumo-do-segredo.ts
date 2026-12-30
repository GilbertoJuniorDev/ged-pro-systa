import { createHash } from 'crypto';

/**
 * O que o banco guarda de um refresh token, de uma troca de senha e de um Convite. São sorteados e não se
 * adivinham: um resumo simples basta, o que não vale para uma senha.
 */
export const resumoDoSegredo = (segredo: string): string => createHash('sha256').update(segredo).digest('hex');
