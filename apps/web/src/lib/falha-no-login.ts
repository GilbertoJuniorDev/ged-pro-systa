/**
 * Por que o login não aconteceu, quando não foi pela credencial. Escrito em `lib/auth.ts` e lido pela
 * tela de login: é só isto que o Auth.js passa de um lado ao outro.
 */
export const FALHA_NO_LOGIN = {
  /** Não se chegou à API, ou ela falhou. */
  INDISPONIVEL: 'indisponivel',
  /** Passou do limite de tentativas. */
  TENTATIVAS: 'tentativas',
} as const;

export type FalhaNoLogin = (typeof FALHA_NO_LOGIN)[keyof typeof FALHA_NO_LOGIN];

const MENSAGENS: Readonly<Record<string, string>> = {
  [FALHA_NO_LOGIN.INDISPONIVEL]: 'Não foi possível entrar agora: o sistema não respondeu. Tente de novo em instantes.',
  [FALHA_NO_LOGIN.TENTATIVAS]: 'Muitas tentativas de entrar. Espere um minuto e tente de novo.',
};

export const mensagemDaFalhaNoLogin = (codigo: string | undefined): string =>
  MENSAGENS[codigo ?? ''] ?? 'Credenciais inválidas. Verifique seu e-mail e senha.';
