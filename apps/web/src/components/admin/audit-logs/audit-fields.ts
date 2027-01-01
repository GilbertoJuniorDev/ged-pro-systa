import { ESCOPO, nomeDaPermissao, PERMISSOES, type ModoUso } from '@ged/types';
import { NIVEL_ACESSO_LABEL } from '@/components/documents/nivel-acesso-badge';
import { COLOR_LABELS, ICON_OPTIONS } from '@/components/departments/department-options';
import {
  DESTINACAO_LABEL,
  EVENTO_INICIO_LABEL,
  UNIDADE_OPTIONS,
} from '@/components/admin/plano-classificacao/plano-classificacao-labels';
import { NIVEL_ENDERECAMENTO_LABEL, SUPORTE_ARQUIVO_LABEL } from '@/lib/enderecamento';
import { FASE_LABEL } from '@/lib/fases';
import { formatarDataCivil } from '@/lib/utils';
import { FUNDAMENTO_LABEL } from '@/types';
import { itemLabel } from './audit-vocabulary';
import { PAPEIS_ANTIGOS, permissaoAntiga } from './modelo-antigo';

type Escrever = (valor: string, modoUso: ModoUso) => string;

interface Campo {
  readonly label: string;
  /** Como mostrar um valor de texto. Sem ele, o texto aparece como foi gravado. */
  readonly escrever?: Escrever;
}

/** Troca os valores conhecidos pelo nome deles; um desconhecido aparece como foi gravado. */
const opcoes =
  (nomes: Readonly<Record<string, string>>): Escrever =>
  (valor) =>
    Object.hasOwn(nomes, valor) ? nomes[valor] : valor;

/** Dia, ou dia e hora. Meia-noite UTC exata é um dia sem hora que passou por `Date`. */
const data: Escrever = (valor) => {
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(valor)) return formatarDataCivil(valor);
  const instante = new Date(valor);
  return /^\d{4}-\d{2}-\d{2}T/.test(valor) && !Number.isNaN(instante.getTime())
    ? instante.toLocaleString('pt-BR')
    : valor;
};

/** De um perfil. Um código que não existe mais aparece como foi gravado. */
const permissao: Escrever = (valor, modoUso) => {
  const conhecida = PERMISSOES.find(({ codigo }) => codigo === valor);
  return conhecida ? nomeDaPermissao(conhecida.codigo, modoUso) : valor;
};

const dinheiro: Escrever = (valor) =>
  /^\d+(\.\d+)?$/.test(valor)
    ? Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : valor;

// Arquivo e Dossiê; Listagem de eliminação; assinatura.
const SITUACOES = {
  ABERTO: 'Aberto', ENCERRADO: 'Encerrado',
  MONTADA: 'Montada', APROVADA: 'Aprovada', EM_EDITAL: 'Em Edital', EXECUTADA: 'Executada',
  RECUSADA: 'Recusada', CANCELADA: 'Cancelada',
  ACTIVE: 'Ativa', TRIAL: 'Em teste', SUSPENDED: 'Suspensa', OVERDUE: 'Vencida', CANCELLED: 'Cancelada',
};
// Telefones e e-mails da empresa.
const TIPOS = {
  CELULAR: 'Celular', RESIDENCIAL: 'Residencial', COMERCIAL: 'Comercial',
  PRINCIPAL: 'Principal', FINANCEIRO: 'Financeiro', OUTRO: 'Outro',
};

const CAMPOS: Readonly<Record<string, Campo>> = {
  id: { label: 'ID' },
  // O nome de uma permissão do modelo antigo era o código dela.
  nome: { label: 'Nome', escrever: permissaoAntiga },
  name: { label: 'Nome' },
  sobrenome: { label: 'Sobrenome' },
  cpf: { label: 'CPF' },
  // O cadastro não guarda mais estes dois; registros antigos podem citá-los.
  dataNascimento: { label: 'Data de nascimento', escrever: data },
  sexo: { label: 'Sexo', escrever: opcoes({ M: 'Masculino', F: 'Feminino', O: 'Outro' }) },
  email: { label: 'E-mail' },
  role: { label: 'Função', escrever: opcoes(PAPEIS_ANTIGOS) },
  isActive: { label: 'Ativo' },
  descricao: { label: 'Descrição' },
  observacao: { label: 'Observação' },
  codigo: { label: 'Código' },
  sigla: { label: 'Sigla' },
  status: { label: 'Situação', escrever: opcoes(SITUACOES) },
  motivo: { label: 'Motivo' },
  createdAt: { label: 'Criado em', escrever: data },
  criadoPor: { label: 'Criado por (ID)' },
  usuarioId: { label: 'Usuário (ID)' },
  perfil: { label: 'Perfil' },
  perfilId: { label: 'Perfil (ID)' },
  escopo: {
    label: 'Tipo de perfil',
    escrever: opcoes({ [ESCOPO.EMPRESA]: 'Da empresa', [ESCOPO.DEPARTAMENTO]: 'Do departamento' }),
  },
  permissoes: { label: 'Permissões', escrever: permissao },
  perfilEmpresa: { label: 'Perfil da empresa' },
  perfisPorDepartamento: { label: 'Perfis nos departamentos' },
  departamento: { label: 'Departamento' },
  permissaoId: { label: 'Permissão (ID)' },
  permissaoNome: { label: 'Permissão', escrever: permissaoAntiga },
  moduloId: { label: 'Módulo (ID)' },
  moduloNome: { label: 'Módulo' },
  departamentoId: { label: 'Departamento (ID)' },
  departamentoIds: { label: 'Departamentos (IDs)' },
  departamentosAdicionais: { label: 'Departamentos adicionais' },
  icone: {
    label: 'Ícone',
    escrever: opcoes(Object.fromEntries(Object.entries(ICON_OPTIONS).map(([icone, { label }]) => [icone, label]))),
  },
  cor: { label: 'Cor', escrever: opcoes(COLOR_LABELS) },

  // Acervo
  nivelAcesso: { label: 'Nível de acesso', escrever: opcoes(NIVEL_ACESSO_LABEL) },
  fundamento: { label: 'Fundamento', escrever: opcoes(FUNDAMENTO_LABEL) },
  fundamentoTexto: { label: 'Texto do Fundamento' },
  acessoDepartamentoIds: { label: 'Departamentos com acesso (IDs)' },
  acessoUsuarioIds: { label: 'Usuários com acesso (IDs)' },
  origem: { label: 'Origem da mudança' },
  entidade: { label: 'Tipo de item', escrever: itemLabel },
  entidadeId: { label: 'Item (ID)' },
  arquivoId: { label: 'Arquivo (ID)' },
  dossieId: { label: 'Dossiê (ID)' },
  arquivoNome: { label: 'Nome do ficheiro' },
  arquivoChave: { label: 'Chave do Conteúdo' },
  numeroProtocolo: { label: 'Número de protocolo' },
  suporte: { label: 'Suporte', escrever: opcoes(SUPORTE_ARQUIVO_LABEL) },
  responsavelId: { label: 'Responsável (ID)' },
  dataAbertura: { label: 'Data de abertura', escrever: data },
  dataEncerramento: { label: 'Data de encerramento', escrever: data },
  fase: { label: 'Fase', escrever: opcoes(FASE_LABEL) },
  faseDesde: { label: 'Na Fase desde', escrever: data },
  excluidoEm: { label: 'Excluído em', escrever: data },
  excluidoPor: { label: 'Excluído por (ID)' },
  motivoExclusao: { label: 'Motivo da exclusão' },
  exclusaoSolicitadaEm: { label: 'Exclusão pedida em', escrever: data },
  exclusaoSolicitadaPor: { label: 'Exclusão pedida por (ID)' },
  motivoExclusaoSolicitada: { label: 'Motivo do pedido de exclusão' },
  motivoRecusa: { label: 'Motivo da recusa' },
  enderecamentoId: { label: 'Local (ID)' },
  nivel: { label: 'Nível do local', escrever: opcoes(NIVEL_ENDERECAMENTO_LABEL) },
  paiId: { label: 'Local superior (ID)' },

  // Gestão documental
  decisao: {
    label: 'Decisão',
    escrever: opcoes({ ELIMINAR: 'Eliminar', PERMANENTE: 'Guarda permanente', PRORROGAR: 'Prorrogar' }),
  },
  justificativa: { label: 'Justificativa' },
  prorrogadoAte: { label: 'Prorrogado até', escrever: data },
  novaLocalizacao: { label: 'Nova localização' },
  ato: { label: 'Guia ou Termo' },
  listagem: { label: 'Listagem de eliminação' },
  itens: { label: 'Itens' },
  documentos: { label: 'Documentos' },
  editalAte: { label: 'Prazo do Edital', escrever: data },
  metodoDescarte: { label: 'Método de descarte' },
  comissao: { label: 'Comissão de avaliação' },
  editalObrigatorio: { label: 'Edital obrigatório' },
  editalPrazoDias: { label: 'Prazo do Edital, em dias' },

  // Classe e Temporalidade
  classeId: { label: 'Classe (ID)' },
  classeMaeId: { label: 'Classe mãe (ID)' },
  temporalidadeId: { label: 'Temporalidade (ID)' },
  temporalidadeVersao: { label: 'Versão da Temporalidade' },
  versao: { label: 'Versão' },
  prazoCorrente: { label: 'Prazo na Fase Corrente' },
  prazoIntermediario: { label: 'Prazo na Fase Intermediária' },
  unidade: {
    label: 'Unidade dos prazos',
    escrever: opcoes(Object.fromEntries(UNIDADE_OPTIONS.map(({ value, label }) => [value, label]))),
  },
  eventoInicio: { label: 'Início da contagem', escrever: opcoes(EVENTO_INICIO_LABEL) },
  destinacao: { label: 'Destinação', escrever: opcoes(DESTINACAO_LABEL) },
  baseLegal: { label: 'Base legal' },
  vigenteDesde: { label: 'Vigente desde', escrever: data },

  // Empresa e assinatura
  cnpj: { label: 'CNPJ' },
  razaoSocial: { label: 'Razão social' },
  nomeFantasia: { label: 'Nome fantasia' },
  matriz: { label: 'Matriz' },
  modoUso: { label: 'Modo de uso' },
  modoAlteradoEm: { label: 'Modo de uso alterado em', escrever: data },
  principal: { label: 'Principal' },
  endereco: { label: 'Endereço de e-mail' },
  numero: { label: 'Número' },
  tipo: { label: 'Tipo', escrever: opcoes(TIPOS) },
  valor: { label: 'Valor', escrever: dinheiro },
  lastPaymentDate: { label: 'Último pagamento', escrever: data },
  nextBillingDate: { label: 'Próximo vencimento', escrever: data },

  // Aparência
  primaryColor: { label: 'Cor primária' },
  secondaryColor: { label: 'Cor secundária' },
  backgroundColor: { label: 'Cor de fundo' },
  useDefaultTheme: { label: 'Usa as cores padrão' },
  logoPath: { label: 'Logo para fundo claro' },
  logoDarkPath: { label: 'Logo para fundo escuro' },
  heroTitle: { label: 'Título do Portal' },
  heroSubtitle: { label: 'Subtítulo do Portal' },
  footerMessage: { label: 'Mensagem do rodapé' },

  // Configurações do sistema
  error_alert_email: { label: 'E-mail dos alertas de erro' },
};

/** A API não grava segredos hoje. Se um dia gravar, o valor não chega à tela. */
const SEGREDO = /passw|passphrase|pwd|(mail|smtp)_?pass|senha|secret|segredo|token|credential|credencia|(api|access|private)_?key/i;

/** O nome do campo em português ou, sem tradução, o nome original. */
export function campoLabel(campo: string): string {
  return Object.hasOwn(CAMPOS, campo) ? CAMPOS[campo].label : campo;
}

export function valorLabel(campo: string, valor: unknown, modoUso: ModoUso): string {
  if (valor === null || valor === undefined || valor === '') return 'Vazio';
  if (SEGREDO.test(campo)) return 'Oculto por segurança';
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (Array.isArray(valor)) {
    return valor.length === 0 ? 'Nenhum' : valor.map((item: unknown) => valorLabel(campo, item, modoUso)).join(', ');
  }
  if (typeof valor === 'object') {
    return Object.entries(valor)
      .map(([nome, item]) => `${campoLabel(nome)}: ${valorLabel(nome, item, modoUso)}`)
      .join('; ');
  }
  const texto = String(valor);
  const escrever = Object.hasOwn(CAMPOS, campo) ? CAMPOS[campo].escrever : undefined;
  return escrever ? escrever(texto, modoUso) : texto;
}
