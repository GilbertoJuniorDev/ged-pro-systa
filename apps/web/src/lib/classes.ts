import type { ClasseDto, ClasseResumo } from '@/types';

// Classes que podem receber Dossiê/Documento: folha, ativa e disponível ao departamento
// (restrição vazia = vale para todos). Sem departamento, só as que valem para todos.
export function classesSelecionaveis(
  classes: readonly ClasseDto[],
  departamentoId: string | undefined,
): ClasseDto[] {
  return classes
    .filter((c) => c.folha && c.isActive)
    .filter(
      (c) =>
        c.departamentoIds.length === 0 ||
        (departamentoId !== undefined && c.departamentoIds.includes(departamentoId)),
    )
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
}

export function rotuloClasse(classe: ClasseResumo | null | undefined): string {
  return classe ? `${classe.codigo} — ${classe.nome}` : 'Não classificado';
}
