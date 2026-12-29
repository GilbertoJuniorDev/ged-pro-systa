import type { ArquivoDto } from '@/types';

/** O Arquivo é do departamento, ou ele é um dos adicionais? */
export function arquivoEhDoDepartamento(
  arquivo: Pick<ArquivoDto, 'departamentoId' | 'departamentosAdicionais'>,
  departamentoId: string,
): boolean {
  return (
    arquivo.departamentoId === departamentoId ||
    arquivo.departamentosAdicionais.some((adicional) => adicional.departamentoId === departamentoId)
  );
}

/** "FIN-2026-001 — Contratos" */
export function tituloDoArquivo(arquivo: Pick<ArquivoDto, 'codigo' | 'nome'>): string {
  return `${arquivo.codigo} — ${arquivo.nome}`;
}
