/** Sem espaços nas pontas; nulo se não sobra nada. */
export function textoOuNulo(texto: string | undefined): string | null {
  const limpo = texto?.trim() ?? '';
  return limpo === '' ? null : limpo;
}
