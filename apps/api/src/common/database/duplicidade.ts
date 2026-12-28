import { ConflictException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

const VIOLACAO_DE_UNICIDADE = '23505';

/**
 * Dois pedidos simultâneos passam os dois pela conferência de "já existe", e quem decide é o
 * índice único. Traduz a recusa do banco na mesma resposta da conferência: 409, com a mensagem da
 * coluna repetida. Coluna sem mensagem segue como erro.
 */
export async function comDuplicidadeTraduzida<T>(
  mensagemPorColuna: Readonly<Record<string, string>>,
  operacao: () => Promise<T>,
): Promise<T> {
  try {
    return await operacao();
  } catch (error) {
    const { code, detail } = (error instanceof QueryFailedError ? error.driverError : {}) as {
      readonly code?: string;
      readonly detail?: string;
    };
    // detail: Key (cpf)=(...) already exists. O texto em volta muda com o idioma do servidor.
    const coluna = /\((\w+)\)=/.exec(detail ?? '')?.[1];
    const mensagem = coluna === undefined ? undefined : mensagemPorColuna[coluna];
    if (code !== VIOLACAO_DE_UNICIDADE || mensagem === undefined) throw error;
    throw new ConflictException(mensagem, { cause: error });
  }
}
