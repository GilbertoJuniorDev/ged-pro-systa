/** O que a API disse do erro ou, sem resposta dela, o texto da tela. */
export const mensagemDeErro = (err: unknown, padrao: string): string => (err instanceof Error ? err.message : padrao);
