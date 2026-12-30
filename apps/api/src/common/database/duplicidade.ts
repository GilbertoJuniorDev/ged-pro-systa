import { ConflictException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { campoPg, codigoPg, VIOLACAO_DE_UNICIDADE } from './codigo-pg';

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
    if (!(error instanceof QueryFailedError) || codigoPg(error) !== VIOLACAO_DE_UNICIDADE) throw error;
    // detail: Key (cpf)=(...) already exists. O texto em volta muda com o idioma do servidor.
    const coluna = /\((\w+)\)=/.exec(campoPg(error, 'detail') ?? '')?.[1];
    const mensagem = coluna === undefined ? undefined : mensagemPorColuna[coluna];
    if (mensagem === undefined) throw error;
    throw new ConflictException(mensagem, { cause: error });
  }
}
