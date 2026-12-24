/**
 * Começo do código de um Arquivo, "FIN-2026-": sigla do departamento dono e ano no fuso da
 * instância. A API acrescenta a sequência ao gravar; a prévia na web para aqui, porque o número
 * só existe depois disso.
 */
export function prefixoDoCodigoDeArquivo(sigla: string, ano: number): string {
  return `${sigla}-${ano}-`;
}
