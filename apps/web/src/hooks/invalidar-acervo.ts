import type { Query, QueryClient } from '@tanstack/react-query';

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
  'avaliacao',
  'atos',
  'eliminacao',
  'dashboard',
] as const;

/**
 * Todo ato que altera um Arquivo, um Dossiê ou um Documento termina aqui. O detalhe do item
 * excluído (`excluidoId`) não é buscado de novo: a API responderia 404 enquanto a tela dele fecha.
 */
export function invalidarAcervo(queryClient: QueryClient, excluidoId?: string): void {
  const ehDoExcluido = ({ queryKey: [, tipo, id] }: Query) =>
    excluidoId !== undefined && tipo === 'detail' && id === excluidoId;

  for (const lista of LISTAS) {
    void queryClient.invalidateQueries({ queryKey: [lista], predicate: (query) => !ehDoExcluido(query) });
    void queryClient.invalidateQueries({ queryKey: [lista], predicate: ehDoExcluido, refetchType: 'none' });
  }
}
