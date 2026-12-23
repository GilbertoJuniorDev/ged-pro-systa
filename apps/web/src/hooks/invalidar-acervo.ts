import type { QueryClient } from '@tanstack/react-query';

/**
 * Arquivos, Dossiês e Documentos aparecem uns nos outros (totais, Classe herdada, encerramento) e
 * nas filas: um ato sobre um deles deixa todas estas listas antigas. Só as que estão na tela são
 * buscadas de novo na hora.
 */
const LISTAS = [
  'arquivos',
  'dossies',
  'documents',
  'classificar-documentos',
  'exclusoes-pendentes',
  'lixeira',
  'dashboard',
] as const;

/** Todo ato que altera um Arquivo, um Dossiê ou um Documento termina aqui. */
export function invalidarAcervo(queryClient: QueryClient): void {
  for (const lista of LISTAS) void queryClient.invalidateQueries({ queryKey: [lista] });
}
