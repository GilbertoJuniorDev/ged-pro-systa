import { BadRequestException } from '@nestjs/common';
import { NIVEL_ACESSO, type NivelAcesso } from '@ged/database';
import { FUNDAMENTO, type Fundamento } from '@ged/types';

export interface FundamentoPedido {
  readonly fundamento?: Fundamento;
  readonly fundamentoTexto?: string;
}

export interface FundamentoGravado {
  readonly fundamento: Fundamento | null;
  readonly fundamentoTexto: string | null;
}

const SEM_FUNDAMENTO: FundamentoGravado = { fundamento: null, fundamentoTexto: null };

/**
 * O Fundamento a gravar quando alguém protocola (`nivelAtual` nulo) ou altera um Documento; `undefined` = fica o
 * que está. É obrigatório sempre que o Nível de acesso passa a ser Restrito ou Sigiloso, e em Público não existe.
 * Sem mudar de nível, um Documento anterior ao Fundamento segue sem ele. A cascata não passa por aqui.
 */
export function resolverFundamento(
  nivelAtual: NivelAcesso | null,
  nivel: NivelAcesso,
  { fundamento, fundamentoTexto }: FundamentoPedido,
): FundamentoGravado | undefined {
  const texto = fundamentoTexto?.trim() ? fundamentoTexto.trim() : null;

  if (nivel === NIVEL_ACESSO.PUBLICO) {
    if (fundamento !== undefined || texto !== null) {
      throw new BadRequestException('Documento Público não tem Fundamento');
    }
    return nivelAtual === nivel ? undefined : SEM_FUNDAMENTO;
  }
  if (fundamento === undefined) {
    if (nivelAtual === nivel && texto === null) return undefined;
    throw new BadRequestException('Informe o Fundamento do Nível de acesso: por que o documento é Restrito ou Sigiloso');
  }
  if (fundamento === FUNDAMENTO.OUTRO && texto === null) {
    throw new BadRequestException('Descreva o Fundamento "Outro" do Nível de acesso');
  }
  if (fundamento !== FUNDAMENTO.OUTRO && texto !== null) {
    throw new BadRequestException('Só o Fundamento "Outro" leva um texto');
  }
  return { fundamento, fundamentoTexto: texto };
}
