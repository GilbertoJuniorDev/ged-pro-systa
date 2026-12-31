import { MODO_USO, PERMISSOES, type ModoUso } from '@ged/types';

/** As que os perfis guardam no RED sem que apareçam, e que a troca põe em vigor. */
export const PERMISSOES_SO_DO_GED = PERMISSOES.filter(({ modos }) => !modos.includes(MODO_USO.RED));

const EM_LISTA = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

interface ModoDescrito {
  readonly modo: ModoUso;
  readonly nome: string;
  readonly resumo: string;
  readonly regras: readonly string[];
}

/** Os dois Modos de uso, lado a lado: só o que o sistema já faz em cada um. */
export const MODOS: readonly ModoDescrito[] = [
  {
    modo: MODO_USO.RED,
    nome: 'Repositório Eletrônico de Documentos',
    resumo: 'Guardar, organizar e encontrar documentos, sem prazos de guarda nem Destinação.',
    regras: [
      'Classificação opcional, com Categorias',
      'Documento excluído vai direto para a Lixeira, por 30 dias',
      'Sem Fases e sem o menu Gestão documental',
    ],
  },
  {
    modo: MODO_USO.GED,
    nome: 'Gerenciador Eletrônico de Documentos',
    resumo: 'Tudo do RED, mais o ciclo de vida conforme a Tabela de Temporalidade.',
    regras: [
      'Classe obrigatória em Dossiês e Documentos avulsos',
      'Fases, prazos de guarda e Destinação',
      'Avaliação, Transferência, Recolhimento e Eliminação controlada',
      'Exclusão só por erro de protocolo, com aprovação de outra pessoa',
    ],
  },
];

/** O que muda ao trocar de RED para GED. */
export const MUDANCAS_PARA_GED: readonly { readonly titulo: string; readonly texto: string }[] = [
  {
    titulo: 'Aparece',
    texto:
      'O menu Gestão documental, a Tabela de Temporalidade, as Fases e os indicadores de prazo. Categorias passa a se chamar Plano de Classificação.',
  },
  {
    titulo: 'Fica obrigatório',
    texto:
      'Escolher uma Classe em Dossiês e Documentos avulsos. Excluir um documento passa a depender da aprovação de outra pessoa.',
  },
  {
    titulo: 'Vai para a fila',
    texto:
      'O que estiver sem Classe entra em Classificar documentos. O que já tem Categoria continua classificado, mas só conta prazo o documento que tiver uma Temporalidade.',
  },
  {
    titulo: 'Passa a valer',
    texto: `Nos perfis que já as têm, ${EM_LISTA.format(PERMISSOES_SO_DO_GED.map(({ rotulo }) => `"${rotulo}"`))}. O RED guarda essas permissões sem mostrá-las.`,
  },
];
