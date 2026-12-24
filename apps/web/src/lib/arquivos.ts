import type { ArquivoDto } from '@/types';

/** O Arquivo é do departamento, ou foi liberado a ele pelos setores adicionais? */
export function arquivoEhDoDepartamento(
  arquivo: Pick<ArquivoDto, 'departamentoId' | 'departamentoIds'>,
  departamentoId: string,
): boolean {
  return arquivo.departamentoId === departamentoId || arquivo.departamentoIds.includes(departamentoId);
}

/** "FIN-2026-001 — Contratos" */
export function tituloDoArquivo(arquivo: Pick<ArquivoDto, 'codigo' | 'nome'>): string {
  return `${arquivo.codigo} — ${arquivo.nome}`;
}
