import { createHash, randomBytes } from 'crypto';
import type { User } from '@ged/database';
import { SITUACAO_DO_CONVITE, type ConvitePendenteDto, type SituacaoDoConvite } from '@ged/types';

const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

type CamposDoConvite = Pick<User, 'convitePendente' | 'conviteCodigoHash' | 'conviteExpiraEm' | 'conviteEnviadoEm'>;

/** O banco guarda só isto do código. */
export const resumoDoCodigo = (codigo: string): string => createHash('sha256').update(codigo).digest('hex');

/**
 * Um Convite novo: o código, que só pode ir para o e-mail, e o que se grava na conta, no lugar do
 * Convite anterior.
 */
export function novoConvite(): { readonly codigo: string; readonly campos: CamposDoConvite } {
  const codigo = randomBytes(32).toString('hex');
  return {
    codigo,
    campos: {
      convitePendente: true,
      conviteCodigoHash: resumoDoCodigo(codigo),
      conviteExpiraEm: new Date(Date.now() + VALIDADE_MS),
      conviteEnviadoEm: null,
    },
  };
}

const venceu = ({ conviteExpiraEm }: Pick<User, 'conviteExpiraEm'>): boolean =>
  conviteExpiraEm === null || conviteExpiraEm.getTime() <= Date.now();

/** `conta`: a que tem o código do link, se alguma tem. */
export function situacaoDoConvite(
  conta: Pick<User, 'isActive' | 'convitePendente' | 'conviteExpiraEm'> | null,
): SituacaoDoConvite {
  if (!conta?.isActive) return SITUACAO_DO_CONVITE.INVALIDO;
  if (!conta.convitePendente) return SITUACAO_DO_CONVITE.USADO;
  return venceu(conta) ? SITUACAO_DO_CONVITE.VENCIDO : SITUACAO_DO_CONVITE.VALIDO;
}

/** Como quem gerencia usuários acompanha o Convite. Nulo: a pessoa já criou a senha. */
export function convitePendenteDe(
  conta: Pick<User, 'convitePendente' | 'conviteExpiraEm' | 'conviteEnviadoEm'>,
): ConvitePendenteDto | null {
  if (!conta.convitePendente) return null;
  return {
    enviado: conta.conviteEnviadoEm !== null,
    expiraEm: (conta.conviteExpiraEm ?? new Date(0)).toISOString(),
    vencido: venceu(conta),
  };
}
