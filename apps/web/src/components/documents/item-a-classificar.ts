import type { DocumentDto } from '@/types';
import type { ItemSemClasse } from './classificar-dialog';

/** Quem recebe a Classe: o Dossiê ou, avulso, o próprio Documento. Nulo se o Dossiê não é visível. */
export function itemAClassificar(
  documento: Pick<DocumentDto, 'id' | 'nome' | 'departamentoId' | 'dossieId'>,
  dossie: DocumentDto['dossie'],
): ItemSemClasse | null {
  const { id, nome, departamentoId, dossieId } = documento;
  if (dossieId === null) return { tipo: 'documento', id, nome, departamentoId };
  return dossie ? { tipo: 'dossie', id: dossie.id, nome: dossie.nome, departamentoId } : null;
}
