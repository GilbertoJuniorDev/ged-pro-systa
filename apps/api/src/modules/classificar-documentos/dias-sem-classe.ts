import { hojeNoFusoDaInstancia } from '@ged/utils';

interface ItemSemClasse {
  readonly createdAt: Date;
  // Só o Documento que já teve Classe.
  readonly semClasseDesde?: string | null;
}

const MS_POR_DIA = 86_400_000;

/** Dias de calendário, em São Paulo, desde que o item ficou sem Classe; 0 = hoje. */
export function diasSemClasse(item: ItemSemClasse, agora: Date = new Date()): number {
  const { semClasseDesde, createdAt } = item;
  const desde = semClasseDesde ?? hojeNoFusoDaInstancia(createdAt);
  const dias = (Date.parse(hojeNoFusoDaInstancia(agora)) - Date.parse(desde)) / MS_POR_DIA;
  return Math.max(0, dias);
}
