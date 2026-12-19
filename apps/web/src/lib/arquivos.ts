import type { ArquivoDto } from '@/types';

/** O Arquivo é do departamento, ou foi liberado a ele pelos setores adicionais? */
export function arquivoEhDoDepartamento(
  arquivo: Pick<ArquivoDto, 'departamentoId' | 'departamentoIds'>,
  departamentoId: string,
): boolean {
  return arquivo.departamentoId === departamentoId || arquivo.departamentoIds.includes(departamentoId);
}
