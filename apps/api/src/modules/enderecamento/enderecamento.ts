import { NIVEL_ENDERECAMENTO, type NivelEnderecamento } from '@ged/database';

// Do nível mais externo para o mais interno.
const ORDEM_DOS_NIVEIS: readonly NivelEnderecamento[] = [
  NIVEL_ENDERECAMENTO.PREDIO,
  NIVEL_ENDERECAMENTO.SALA,
  NIVEL_ENDERECAMENTO.ESTANTE,
  NIVEL_ENDERECAMENTO.PRATELEIRA,
  NIVEL_ENDERECAMENTO.CAIXA,
];

// Nome como exibido: sem espaços nas pontas nem repetidos.
export function limparNomeEnderecamento(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

// Chave de comparação entre irmãos. A migração 1782950448000 usa a mesma regra em SQL.
export function normalizarNomeEnderecamento(nome: string): string {
  return limparNomeEnderecamento(nome).toLowerCase();
}

// Um nó só fica sob um nó de nível mais externo; níveis intermediários podem ser pulados.
export function podeFicarSob(nivel: NivelEnderecamento, nivelDoPai: NivelEnderecamento): boolean {
  return ORDEM_DOS_NIVEIS.indexOf(nivelDoPai) < ORDEM_DOS_NIVEIS.indexOf(nivel);
}
