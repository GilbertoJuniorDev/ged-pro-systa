import { type ArgumentMetadata, BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** `id`, `departamentoId`, `accessUserIds`. */
const NOME_DE_ID = /^id$|Ids?$/;

/**
 * Prepara o que chega no caminho, na busca e no corpo, antes da validação de cada rota. Recusa o
 * texto que o banco não grava, o id malformado no caminho e o corpo que é uma lista. Deixa os ids em
 * minúsculas, como o banco os devolve: o código os compara como texto.
 */
@Injectable()
export class EntradaPipe implements PipeTransform<unknown, unknown> {
  transform(valor: unknown, { type, data }: ArgumentMetadata): unknown {
    // `custom`: o que os decorators da própria API entregam, como o usuário da sessão.
    if (type === 'custom') return valor;
    if (type === 'body' && Array.isArray(valor)) {
      throw new BadRequestException('O corpo do pedido não pode ser uma lista');
    }
    const pronto = preparar(valor, data);
    if (type === 'param' && data !== undefined && NOME_DE_ID.test(data) && !(typeof pronto === 'string' && UUID.test(pronto))) {
      throw new BadRequestException('O endereço tem um identificador que não é válido');
    }
    return pronto;
  }
}

/** O caractere nulo e a metade solta de um caractere, como a de um emoji cortado ao meio. */
const NAO_SE_GRAVA = /[\0\p{Surrogate}]/u;

export function exigirTextoQueSeGrava(texto: string): void {
  if (NAO_SE_GRAVA.test(texto)) {
    throw new BadRequestException('Um dos textos enviados tem um caractere que não é aceito');
  }
}

/** Muito mais do que qualquer rota recebe: uma lista dentro da outra. */
const NIVEIS = 32;

function preparar(valor: unknown, nome?: string, nivel = 0): unknown {
  if (nivel > NIVEIS) throw new BadRequestException('O pedido tem dados demais uns dentro dos outros');
  if (typeof valor === 'string') {
    exigirTextoQueSeGrava(valor);
    return nome !== undefined && NOME_DE_ID.test(nome) && UUID.test(valor) ? valor.toLowerCase() : valor;
  }
  if (Array.isArray(valor)) return valor.map((item: unknown) => preparar(item, nome, nivel + 1));
  if (typeof valor !== 'object' || valor === null) return valor;
  return Object.fromEntries(
    Object.entries(valor).map(([chave, item]) => {
      exigirTextoQueSeGrava(chave);
      return [chave, preparar(item, chave, nivel + 1)];
    }),
  );
}
