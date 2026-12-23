import type { ImpedimentoClassificacao } from '@/types';

/** Por que um item da fila não pode ser classificado agora, e o que resolve. */
export const MOTIVO_DO_IMPEDIMENTO: Readonly<Record<ImpedimentoClassificacao, string>> = {
  SEM_ALCANCE: 'Sem departamento: só quem o protocolou ou um administrador pode classificar.',
  FORA_DA_CORRENTE: 'Já saiu da Fase Corrente: a Classe não pode mais mudar.',
  DOSSIE_ENCERRADO: 'Dossiê encerrado: reabra-o para classificar.',
  ARQUIVO_ENCERRADO: 'O Arquivo deste Dossiê está encerrado: reabra-o para classificar.',
};
