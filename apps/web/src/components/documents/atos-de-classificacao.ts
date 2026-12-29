import type { DocumentDto } from '@/types';

type Alvo = Pick<DocumentDto, 'acoes' | 'departamentoId' | 'dossieId'>;

/**
 * Dar Classe pela janela Classificar (GED). Sem departamento, o Documento passa ao Departamento ativo, o que
 * é também mudá-lo de departamento e protocolá-lo ali.
 */
export function podeDarClasse({ acoes = [], departamentoId }: Alvo, protocolaNoAtivo: boolean): boolean {
  if (!acoes.includes('CLASSIFICAR')) return false;
  return departamentoId !== null || (acoes.includes('MUDAR_DEPARTAMENTO') && protocolaNoAtivo);
}

/** Só classifica: na janela de edição muda a Classe do avulso, e nada mais. */
export function soMudaAClasse({ acoes = [], departamentoId, dossieId }: Alvo): boolean {
  return (
    acoes.includes('CLASSIFICAR') && !acoes.includes('EDITAR_DOCUMENTOS') && departamentoId !== null && dossieId === null
  );
}

/** O nome da janela de edição, e do que a abre. No RED, a quem só classifica, ela só define a Categoria. */
export const rotuloAlterarClassificacao = (alvo: Alvo, isGed: boolean): string =>
  !isGed && soMudaAClasse(alvo) ? 'Definir categoria' : 'Alterar classificação';
