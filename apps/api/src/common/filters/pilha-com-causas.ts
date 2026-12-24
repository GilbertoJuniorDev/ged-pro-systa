/**
 * Pilha do erro seguida da de cada `cause`, para o log. Vão só nome, mensagem e pilha: as
 * outras propriedades de um erro podem trazer credenciais ou cabeçalhos assinados.
 */
export function pilhaComCausas(erro: unknown): string | undefined {
  if (!(erro instanceof Error)) return undefined;

  const partes = [erro.stack ?? tituloDe(erro)];
  const vistos = new Set<unknown>([erro]);
  let causa = erro.cause;
  while (causa !== undefined && causa !== null && !vistos.has(causa)) {
    vistos.add(causa);
    partes.push(`Causa: ${descrever(causa)}`);
    causa = causa instanceof Error ? causa.cause : undefined;
  }
  return partes.join('\n');
}

function descrever(causa: unknown): string {
  if (!(causa instanceof Error)) return String(causa);
  const titulo = tituloDe(causa);
  // O SDK do Storage dá o nome depois de criar o erro, e a pilha não o mostra
  const pilha = causa.stack ?? '';
  return pilha.startsWith(titulo) ? pilha : `${titulo}\n${pilha}`;
}

function tituloDe(erro: Error): string {
  return `${erro.name}: ${erro.message}`;
}
