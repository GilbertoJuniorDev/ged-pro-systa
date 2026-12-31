/** Os jeitos em que um registro antigo pode ter o id, para a busca usar o índice. */
export function formasDoId(id: string): readonly string[] {
  const semHifens = id.replaceAll('-', '');
  return [id, semHifens, `{${id}}`, `{${semHifens}}`].flatMap((forma) => [forma, forma.toUpperCase()]);
}

/**
 * O id como está no banco. Registros antigos guardaram o do endereço, que o Postgres aceita em maiúsculas,
 * sem hífens ou entre chaves. Nulo: não dá para saber de qual item é.
 */
export function idComoNoBanco(entidadeId: string | null): string | null {
  const hex = entidadeId?.trim().replace(/[{}-]/g, '').toLowerCase() ?? '';
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
