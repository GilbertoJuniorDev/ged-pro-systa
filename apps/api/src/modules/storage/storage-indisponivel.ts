import { ServiceUnavailableException } from '@nestjs/common';

// Falha do Storage (rede, credencial, bucket, Chave) para quem está do outro lado do HTTP. Não
// diz se a Chave existe: sem `ListBucket`, a AWS nega o acesso nos dois casos. A causa segue
// em `cause`, que o AllExceptionsFilter põe no log.
export function storageIndisponivel(causa: unknown): ServiceUnavailableException {
  return new ServiceUnavailableException('Storage indisponível, tente novamente', { cause: causa });
}

export async function exigirStorage<T>(operacao: Promise<T>): Promise<T> {
  try {
    return await operacao;
  } catch (error) {
    throw storageIndisponivel(error);
  }
}
