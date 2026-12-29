import type { ImpedimentoClassificacao } from '@/types';

/** Por que um item da fila não pode ser classificado agora, e o que resolve. */
export const MOTIVO_DO_IMPEDIMENTO: Readonly<Record<ImpedimentoClassificacao, string>> = {
  SEM_PERMISSAO: 'Você não pode classificar itens do departamento dele.',
  SEM_ALCANCE:
    'Sem departamento: só o classifica quem o protocolou, se puder também editar e protocolar aqui, ou quem acessa todos os departamentos.',
  FORA_DA_CORRENTE: 'Já saiu da Fase Corrente: a Classe não pode mais mudar.',
  DOSSIE_ENCERRADO: 'Dossiê encerrado: reabra-o para classificar.',
  ARQUIVO_ENCERRADO: 'O Arquivo deste Dossiê está encerrado: reabra-o para classificar.',
  // Não diz quais nem por quê: a pessoa pode não ver os itens.
  ITENS_DO_DOSSIE: 'Este Dossiê guarda itens que não deixam mudar a Classe.',
};
