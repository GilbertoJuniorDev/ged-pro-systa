/** "1 documento", "1.250 documentos". Não trata o zero: cada tela o diz a seu modo. */
export const quantos = (total: number, um: string, varios: string): string =>
  `${total.toLocaleString('pt-BR')} ${total === 1 ? um : varios}`;
