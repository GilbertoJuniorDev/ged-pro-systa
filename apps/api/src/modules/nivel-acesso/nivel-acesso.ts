import { BadRequestException } from '@nestjs/common';
import { NIVEL_ACESSO } from '@ged/database';
import type { NivelAcesso } from '@ged/database';

// O que os indicadores "Confidenciais" somam.
export const NIVEIS_CONFIDENCIAIS = [NIVEL_ACESSO.RESTRITO, NIVEL_ACESSO.SIGILOSO] as const;

// Ordem de restrição: quanto maior, mais restrito.
const ORDEM: Readonly<Record<NivelAcesso, number>> = {
  [NIVEL_ACESSO.PUBLICO]: 0,
  [NIVEL_ACESSO.RESTRITO]: 1,
  [NIVEL_ACESSO.SIGILOSO]: 2,
};

const ROTULO: Readonly<Record<NivelAcesso, string>> = {
  [NIVEL_ACESSO.PUBLICO]: 'Público',
  [NIVEL_ACESSO.RESTRITO]: 'Restrito',
  [NIVEL_ACESSO.SIGILOSO]: 'Sigiloso',
};

export function ehMenosRestrito(nivel: NivelAcesso, referencia: NivelAcesso): boolean {
  return ORDEM[nivel] < ORDEM[referencia];
}

export function maisRestrito(a: NivelAcesso, b: NivelAcesso): NivelAcesso {
  return ehMenosRestrito(a, b) ? b : a;
}

export interface Contencao {
  // Como o filho e o pai aparecem na mensagem: "do dossiê" / "do arquivo".
  readonly filho: 'do dossiê' | 'do documento';
  readonly pai: 'do arquivo' | 'do dossiê';
}

export const DOSSIE_NO_ARQUIVO: Contencao = { filho: 'do dossiê', pai: 'do arquivo' };
export const DOCUMENTO_NO_DOSSIE: Contencao = { filho: 'do documento', pai: 'do dossiê' };

// Invariante (spec #30): um item contido nunca é menos restrito que quem o contém.
export function assertNaoMenosRestritoQueOPai(
  nivelFilho: NivelAcesso,
  nivelPai: NivelAcesso,
  contencao: Contencao,
): void {
  if (ehMenosRestrito(nivelFilho, nivelPai)) {
    throw new BadRequestException(
      `O nível de acesso ${contencao.filho} não pode ser menos restrito que o ${contencao.pai} que o contém (${ROTULO[nivelPai]})`,
    );
  }
}
