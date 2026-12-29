import type { DocumentDto } from '@/types';

type Alvo = Pick<DocumentDto, 'acoes' | 'departamentoId' | 'dossieId'>;

/**
 * Dar Classe pela janela Classificar (GED). Sem departamento, o Documento passa ao Departamento ativo, o que
 * é também editá-lo e protocolá-lo ali.
 */
export function podeDarClasse({ acoes = [], departamentoId }: Alvo, protocolaNoAtivo: boolean): boolean {
  if (!acoes.includes('CLASSIFICAR')) return false;
  return departamentoId !== null || (acoes.includes('EDITAR_DOCUMENTOS') && protocolaNoAtivo);
}

/** Só classifica: na janela de edição muda a Classe do avulso, e nada mais. */
export function soMudaAClasse({ acoes = [], departamentoId, dossieId }: Alvo): boolean {
  return (
    acoes.includes('CLASSIFICAR') && !acoes.includes('EDITAR_DOCUMENTOS') && departamentoId !== null && dossieId === null
  );
}
