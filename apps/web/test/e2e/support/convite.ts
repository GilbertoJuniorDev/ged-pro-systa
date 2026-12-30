import type { APIRequestContext } from '@playwright/test';
import type { PerfisDoUsuarioInput, UserDto } from '@ged/types';

import { pedirApi } from './api';
import type { Pedir } from './perfis';

/** O Mailhog, para onde a API local manda os e-mails. É partilhado: só se lê, e pelo destinatário. */
const MAILHOG_URL = process.env['MAILHOG_URL'] ?? 'http://localhost:8025';

interface Mensagem {
  readonly Content: { readonly Body: string };
}

/** Desfaz o quoted-printable do corpo e o escape do HTML. */
const texto = (corpo: string): string =>
  corpo
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_tudo, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#x3D;/gi, '=');

/** Quantos e-mails com este link a pessoa recebeu, e o mais recente. */
async function linkRecebido(
  request: APIRequestContext,
  email: string,
  noLink: RegExp,
): Promise<{ readonly total: number; readonly link: string | undefined }> {
  const resposta = await request.get(`${MAILHOG_URL}/api/v2/search`, { params: { kind: 'to', query: email, limit: '50' } });
  const { items } = (await resposta.json()) as { items: readonly Mensagem[] };
  const links = items.flatMap(({ Content }) => noLink.exec(texto(Content.Body)) ?? []);
  return { total: links.length, link: links[0] };
}

export async function conviteRecebido(
  request: APIRequestContext,
  email: string,
): Promise<{ readonly total: number; readonly link: string }> {
  const { total, link } = await linkRecebido(request, email, /https?:\/\/[^\s"<]+\/convite#codigo=[0-9a-f]+/);
  if (!link) throw new Error(`${email} não recebeu um Convite em ${MAILHOG_URL}.`);
  return { total, link };
}

/** O da recuperação de senha, que sai depois da resposta ao pedido. */
export const recuperacaoRecebida = (request: APIRequestContext, email: string) =>
  linkRecebido(request, email, /https?:\/\/[^\s"<]+\/reset-password#token=[0-9a-f]+/);

/** Aceita pela API o último Convite que a pessoa recebeu. */
export async function aceitarConvite(request: APIRequestContext, apiUrl: string, email: string, senha: string): Promise<void> {
  const { link } = await conviteRecebido(request, email);
  const codigo = new URLSearchParams(new URL(link).hash.slice(1)).get('codigo');
  await pedirApi(request, `${apiUrl}/convites/aceitar`, { method: 'POST', data: { codigo, senha } });
}

interface Pessoa {
  readonly email: string;
  readonly password: string;
  readonly nome: string;
  readonly cpf?: string;
}

/**
 * Deixa a pessoa com estes perfis, ativa e com esta senha: cadastra e aceita o Convite, ou reativa a que
 * ficou de outra execução. Devolve o id.
 */
export async function pessoaCom(
  request: APIRequestContext,
  apiUrl: string,
  pedir: Pedir,
  { email, password, nome, cpf }: Pessoa,
  perfis: Partial<PerfisDoUsuarioInput>,
): Promise<string> {
  const existente = (await pedir<readonly UserDto[]>('GET', '/users')).find((pessoa) => pessoa.email === email);
  let convite = existente?.convite;
  let id = existente?.id;
  if (id) {
    await pedir('PATCH', `/users/${id}`, perfis);
    await pedir('PATCH', `/users/${id}/status`, { isActive: true });
    if (convite) await pedir('POST', `/users/${id}/convite`);
  } else {
    const pessoaFisica = { nome, sobrenome: 'e2e', ...(cpf && { cpf }) };
    ({ id, convite } = await pedir<UserDto>('POST', '/users', { email, ...perfis, name: `${nome} e2e`, pessoaFisica }));
  }
  if (convite) await aceitarConvite(request, apiUrl, email, password);
  return id;
}
