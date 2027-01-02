import { z } from 'zod';
import { FUNDAMENTO, FUNDAMENTO_TEXTO_MAX, NIVEL_ACESSO, type Fundamento, type NivelAcesso } from '@/types';

export interface FundamentoValue {
  /** Vazio: ainda não escolhido. */
  readonly fundamento: Fundamento | '';
  /** Só o "Outro" leva texto. */
  readonly fundamentoTexto: string;
}

export const SEM_FUNDAMENTO: FundamentoValue = { fundamento: '', fundamentoTexto: '' };

export const fundamentoSchema = {
  fundamento: z.union([z.literal(''), z.nativeEnum(FUNDAMENTO)]),
  fundamentoTexto: z.string().max(FUNDAMENTO_TEXTO_MAX, `Máximo ${FUNDAMENTO_TEXTO_MAX} caracteres`),
};

type NivelComFundamento = FundamentoValue & { readonly nivelAcesso: NivelAcesso };

/** O Público não tem Fundamento. `obrigatorio` falso é o do Documento anterior ao Fundamento, no mesmo nível. */
export function refinarFundamento(value: NivelComFundamento, ctx: z.RefinementCtx, obrigatorio = true): void {
  if (value.nivelAcesso === NIVEL_ACESSO.PUBLICO) return;
  if (value.fundamento === '' && obrigatorio) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fundamento'], message: 'Selecione o Fundamento' });
  }
  if (value.fundamento === FUNDAMENTO.OUTRO && value.fundamentoTexto.trim() === '') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fundamentoTexto'], message: 'Descreva o Fundamento' });
  }
}

/** O que a API recebe: nada no Público, e o texto só com "Outro". */
export function fundamentoParaEnviar({ nivelAcesso, fundamento, fundamentoTexto }: NivelComFundamento): {
  readonly fundamento?: Fundamento;
  readonly fundamentoTexto?: string;
} {
  if (nivelAcesso === NIVEL_ACESSO.PUBLICO || fundamento === '') return {};
  return fundamento === FUNDAMENTO.OUTRO ? { fundamento, fundamentoTexto: fundamentoTexto.trim() } : { fundamento };
}
