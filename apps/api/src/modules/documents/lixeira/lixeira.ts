// Lixeira: um Documento excluído fica restaurável por 30 dias; depois a purga diária o apaga
// de vez, com o Conteúdo no Storage.
export const DIAS_NA_LIXEIRA = 30;

const DIA_EM_MS = 24 * 60 * 60 * 1000;

// Quando o Documento excluído em `excluidoEm` será apagado definitivamente.
export function purgaEm(excluidoEm: Date): Date {
  return new Date(excluidoEm.getTime() + DIAS_NA_LIXEIRA * DIA_EM_MS);
}

// Excluídos antes deste instante já cumpriram os 30 dias na Lixeira.
export function limiteDePurga(agora: Date): Date {
  return new Date(agora.getTime() - DIAS_NA_LIXEIRA * DIA_EM_MS);
}
