import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { Error as MongooseError } from 'mongoose';
import { QueryFailedError } from 'typeorm';
import { codigoPg, ITEM_EM_LISTAGEM, TRAVAS_CRUZADAS, VIOLACAO_DE_CHAVE_ESTRANGEIRA } from '../database/codigo-pg';

/** Recusas do Postgres ao valor recebido, e não à consulta: a validação da rota o deixou passar. */
const VALORES_RECUSADOS: ReadonlySet<unknown> = new Set([
  '22001', // texto maior que a coluna
  '22003', // número fora do intervalo
  '22007', // data malformada
  '22008', // data fora do intervalo
  '22021', // texto que o banco não grava
  '22P02', // id, número ou opção malformados
  '22P05', // o mesmo, dentro de um JSON
  '23502', // nulo onde não se aceita
]);
const VALOR_RECUSADO = 'Um dos valores enviados não é aceito. Confira os dados e tente de novo.';

const RECUSA_DE_ITEM_EM_LISTAGEM =
  'O item está em uma Listagem de eliminação em andamento e não pode mudar. Para mudá-lo, a Listagem precisa ser cancelada.';
const RECUSA_DE_TRAVAS_CRUZADAS = 'Outra pessoa mudou o mesmo item agora. Nada foi gravado: tente de novo.';

/**
 * O que o pedido errou, mas chega como erro de outra camada, vira a exceção HTTP equivalente;
 * qualquer outro valor volta como veio. São quatro casos: o Express recusa um pedido (corpo grande
 * demais, charset desconhecido) com um erro que traz o status e diz com `expose` que a mensagem foi
 * escrita para o cliente; o banco recusa um valor, com uma mensagem que fica só no log; recusa mudar um
 * item que está numa Listagem de eliminação em andamento; ou desfaz um de dois pedidos que se cruzaram.
 */
export function comoExcecaoHttp(lancado: unknown): unknown {
  if (ehErroDoPedido(lancado)) return new HttpException(lancado.message, lancado.status, { cause: lancado });
  if (codigoPg(lancado) === ITEM_EM_LISTAGEM) return new ConflictException(RECUSA_DE_ITEM_EM_LISTAGEM, { cause: lancado });
  if (codigoPg(lancado) === TRAVAS_CRUZADAS) return new ConflictException(RECUSA_DE_TRAVAS_CRUZADAS, { cause: lancado });
  const recusa = recusaDoBanco(lancado);
  return recusa === undefined ? lancado : new BadRequestException(recusa, { cause: lancado });
}

function ehErroDoPedido(erro: unknown): erro is Error & { readonly status: number } {
  if (!(erro instanceof Error) || erro instanceof HttpException) return false;
  if (!('expose' in erro) || erro.expose !== true) return false;
  return 'status' in erro && typeof erro.status === 'number' && erro.status >= 400 && erro.status < 500;
}

function recusaDoBanco(erro: unknown): string | undefined {
  if (erro instanceof MongooseError.CastError) return VALOR_RECUSADO;
  if (!(erro instanceof QueryFailedError)) return undefined;
  const code = codigoPg(erro);
  if (VALORES_RECUSADOS.has(code)) return VALOR_RECUSADO;
  // Num DELETE, o mesmo código diz que o item removido está em uso.
  if (code === VIOLACAO_DE_CHAVE_ESTRANGEIRA && !erro.query.startsWith('DELETE')) {
    return 'Um dos itens escolhidos não existe mais. Atualize a página e tente de novo.';
  }
  return undefined;
}
