import { ConflictException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { comDuplicidadeTraduzida } from './duplicidade';

const MENSAGENS = { cpf: 'Já existe uma pessoa com este CPF' };

const doBanco = (campos: { readonly code: string; readonly detail?: string }) =>
  new QueryFailedError('INSERT', [], Object.assign(new Error('pg'), campos));

const traduzir = (erro: unknown): Promise<unknown> =>
  comDuplicidadeTraduzida(MENSAGENS, () => Promise.reject(erro)).catch((recebido: unknown) => recebido);

describe('comDuplicidadeTraduzida', () => {
  it('should answer 409 with the message of the column, in whatever language the server speaks', async () => {
    const original = doBanco({ code: '23505', detail: 'Chave (cpf)=(11144477735) já existe.' });
    const recebido = await traduzir(original);
    expect(recebido).toBeInstanceOf(ConflictException);
    expect(recebido).toMatchObject({ message: MENSAGENS.cpf, cause: original });
  });

  it('should let any other failure through as it came', async () => {
    const outros = [
      doBanco({ code: '23505', detail: 'Key (email)=(x) already exists.' }),
      doBanco({ code: '23505' }),
      doBanco({ code: '23503', detail: 'Key (cpf)=(x) is not present in table "x".' }),
      new Error('Key (cpf)=(x) already exists.'),
    ];
    for (const erro of outros) expect(await traduzir(erro)).toBe(erro);
  });

  it('should return what the operation returns', async () => {
    await expect(comDuplicidadeTraduzida(MENSAGENS, () => Promise.resolve('feito'))).resolves.toBe('feito');
  });
});
