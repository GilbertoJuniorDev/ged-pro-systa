import { createHash } from 'node:crypto';

// SHA-256 (hex) do Conteúdo — prova de integridade do Documento.
export function hashSha256(conteudo: Buffer): string {
  return createHash('sha256').update(conteudo).digest('hex');
}

// Mesmo hash lido do Storage em fluxo, sem carregar o Conteúdo inteiro na memória.
export async function hashSha256DoStream(stream: NodeJS.ReadableStream): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of stream) {
    hash.update(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return hash.digest('hex');
}
