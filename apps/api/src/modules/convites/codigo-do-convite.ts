import { randomBytes } from 'crypto';
import type { User } from '@ged/database';
import { CONVITE_VALIDADE_DIAS, SITUACAO_DO_CONVITE, type ConvitePendenteDto, type SituacaoDoConvite } from '@ged/types';
import { resumoDoSegredo } from '../../common/seguranca/resumo-do-segredo';

const VALIDADE_MS = CONVITE_VALIDADE_DIAS * 24 * 60 * 60 * 1000;

type CamposDoConvite = Pick<User, 'convitePendente' | 'conviteCodigoHash' | 'conviteExpiraEm' | 'conviteEnviadoEm'>;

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
      conviteCodigoHash: resumoDoSegredo(codigo),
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
