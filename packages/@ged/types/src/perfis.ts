import type { ModoUso } from './index';

/** Onde uma permissão ou um perfil vale: na instalação inteira ou em um departamento. */
export const ESCOPO = {
  EMPRESA: 'EMPRESA',
  DEPARTAMENTO: 'DEPARTAMENTO',
} as const;

export type Escopo = (typeof ESCOPO)[keyof typeof ESCOPO];

interface TextoDePermissao {
  readonly rotulo: string;
  readonly descricao: string;
}

interface DefinicaoDePermissao extends TextoDePermissao {
  readonly codigo: string;
  readonly escopo: Escopo;
  /** Modos de uso em que aparece. Fora deles, continua guardada no perfil, mas não se mostra. */
  readonly modos: readonly ModoUso[];
  /** Como se chama no RED, quando lá o nome é outro. */
  readonly noRed?: TextoDePermissao;
}

/** Na ordem da matriz. */
const LISTA = [
  {
    codigo: 'VISUALIZAR',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Visualizar',
    descricao: 'Ver os Arquivos, Dossiês e Documentos do departamento. Todo perfil do departamento tem.',
  },
  {
    codigo: 'BAIXAR',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Baixar',
    descricao: 'Baixar o Conteúdo dos Documentos.',
  },
  {
    codigo: 'PROTOCOLAR',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Protocolar',
    descricao: 'Dar entrada de novos Documentos no Acervo.',
  },
  {
    codigo: 'EDITAR_DOCUMENTOS',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Editar documentos',
    descricao: 'Alterar os dados dos Documentos.',
  },
  {
    codigo: 'GERENCIAR_DOSSIES',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar Dossiês',
    descricao: 'Criar, editar, encerrar, reabrir e remover Dossiês.',
  },
  {
    codigo: 'GERENCIAR_ARQUIVOS',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar Arquivos',
    descricao: 'Criar, editar, encerrar, reabrir e remover Arquivos.',
  },
  {
    codigo: 'EXCLUIR',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Excluir',
    descricao: 'Pedir a exclusão de Documentos protocolados por erro, que outra pessoa aprova.',
    noRed: { rotulo: 'Excluir', descricao: 'Enviar Documentos à Lixeira, com o motivo.' },
  },
  {
    codigo: 'GERENCIAR_LIXEIRA',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar Lixeira',
    descricao: 'Ver a Lixeira e restaurar Documentos.',
  },
  {
    codigo: 'CLASSIFICAR',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Classificar',
    descricao: 'Atribuir e trocar a Classe de Dossiês e Documentos.',
    noRed: {
      rotulo: 'Definir categoria',
      descricao: 'Definir e trocar a categoria de Dossiês e Documentos.',
    },
  },
  {
    codigo: 'GERENCIAR_NIVEL_ACESSO',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar Nível de acesso',
    descricao: 'Mudar o Nível de acesso e escolher quem abre cada item.',
  },
  {
    codigo: 'TRANSFERIR_RECOLHER',
    escopo: 'DEPARTAMENTO',
    modos: ['GED'],
    rotulo: 'Transferir e recolher',
    descricao: 'Passar Documentos à Fase Intermediária e à Permanente.',
  },
  {
    codigo: 'APROVAR_EXCLUSAO',
    escopo: 'DEPARTAMENTO',
    modos: ['GED'],
    rotulo: 'Aprovar exclusão',
    descricao: 'Aprovar ou recusar os pedidos de exclusão de outras pessoas, nunca os próprios.',
  },
  {
    codigo: 'MONTAR_ELIMINACAO',
    escopo: 'DEPARTAMENTO',
    modos: ['GED'],
    rotulo: 'Montar listagem de eliminação',
    descricao: 'Reunir em uma Listagem os itens avaliados para Eliminação.',
  },
  {
    codigo: 'APROVAR_ELIMINACAO',
    escopo: 'DEPARTAMENTO',
    modos: ['GED'],
    rotulo: 'Aprovar eliminação',
    descricao: 'Aprovar, recusar e executar as Listagens montadas por outras pessoas, nunca as próprias.',
  },
  {
    codigo: 'ACESSAR_SIGILOSOS',
    escopo: 'DEPARTAMENTO',
    modos: ['RED', 'GED'],
    rotulo: 'Acessar sigilosos',
    descricao: 'Abrir os Documentos Sigilosos do departamento sem liberação individual.',
  },
  {
    codigo: 'GERENCIAR_USUARIOS_PERFIS',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar usuários e perfis',
    descricao: 'Cadastrar pessoas, dar perfis a elas e ajustar o que cada perfil permite.',
  },
  {
    codigo: 'GERENCIAR_DEPARTAMENTOS',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar departamentos',
    descricao: 'Cadastrar, editar, inativar e remover departamentos.',
  },
  {
    codigo: 'EDITAR_CONFIGURACOES',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Editar empresa, configurações e Aparência',
    descricao: 'Alterar os dados da empresa, as configurações do sistema, as cores e os Logos.',
  },
  {
    codigo: 'TROCAR_MODO_USO',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Trocar Modo de uso',
    descricao: 'Passar o sistema de RED para GED. A volta para RED é só com a Systa.',
  },
  {
    codigo: 'GERENCIAR_CLASSIFICACAO',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar Plano de Classificação e Temporalidade',
    descricao: 'Criar, editar e remover Classes e publicar Temporalidades.',
    noRed: { rotulo: 'Gerenciar categorias', descricao: 'Criar, editar e remover categorias.' },
  },
  {
    codigo: 'GERENCIAR_ENDERECAMENTO_TIPOS',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Gerenciar Endereçamento e Tipos documentais',
    descricao: 'Manter os locais da guarda física e a lista de Tipos documentais.',
  },
  {
    codigo: 'ACESSAR_TODOS_DEPARTAMENTOS',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Acessar todos os departamentos',
    descricao: 'Ter todas as permissões do departamento em todos eles, menos "Acessar sigilosos".',
  },
  {
    codigo: 'CONSULTAR_AUDITORIA',
    escopo: 'EMPRESA',
    modos: ['RED', 'GED'],
    rotulo: 'Consultar Auditoria',
    descricao: 'Ver o registro das ações realizadas no sistema.',
  },
] as const satisfies readonly DefinicaoDePermissao[];

/** Gravado no banco, em `perfis.permissoes`: não renomeie um existente sem migration. */
export type CodigoPermissao = (typeof LISTA)[number]['codigo'];

/** Só as que valem na instalação inteira, dadas pelo perfil da empresa. */
export type PermissaoDaEmpresa = Extract<(typeof LISTA)[number], { readonly escopo: 'EMPRESA' }>['codigo'];

export const PERMISSOES_DA_EMPRESA: readonly PermissaoDaEmpresa[] = LISTA.flatMap((permissao) =>
  permissao.escopo === 'EMPRESA' ? [permissao.codigo] : [],
);

/** Só as que valem em um departamento, dadas pelo perfil nele. */
export type PermissaoDoDepartamento = Exclude<CodigoPermissao, PermissaoDaEmpresa>;

export const PERMISSOES_DO_DEPARTAMENTO: readonly PermissaoDoDepartamento[] = LISTA.flatMap((permissao) =>
  permissao.escopo === 'DEPARTAMENTO' ? [permissao.codigo] : [],
);

/**
 * O acesso de um departamento adicional a um Arquivo ou Documento. Leitura: ver e baixar. Edição: usar nele
 * as permissões do perfil que a pessoa tem naquele departamento, menos o que é só do departamento dono.
 */
export const TIPO_DE_ACESSO = { LEITURA: 'LEITURA', EDICAO: 'EDICAO' } as const;

export type TipoDeAcesso = (typeof TIPO_DE_ACESSO)[keyof typeof TIPO_DE_ACESSO];

export const TIPO_DE_ACESSO_ROTULO: Readonly<Record<TipoDeAcesso, string>> = { LEITURA: 'Leitura', EDICAO: 'Edição' };

/** Como a API devolve um departamento adicional; o nome vale também para um que a pessoa não acessa. */
export interface DepartamentoAdicionalDto {
  readonly departamentoId: string;
  readonly nome: string;
  readonly tipo: TipoDeAcesso;
}

/** Como se envia um. Sem `tipo`, o que já está liberado fica como está, e um novo entra em Leitura. */
export interface DepartamentoAdicionalInput {
  readonly departamentoId: string;
  readonly tipo?: TipoDeAcesso;
}

/**
 * O que se pode fazer num Documento, além de vê-lo: cada resposta dele diz quais a pessoa pode (`acoes`).
 * Excluir, decidir a exclusão, mudar o Nível de acesso e mudar de departamento são só do departamento dono.
 */
export const ACOES_NO_DOCUMENTO = [
  'BAIXAR',
  'EDITAR_DOCUMENTOS',
  'MUDAR_DEPARTAMENTO',
  'EXCLUIR',
  'GERENCIAR_LIXEIRA',
  'CLASSIFICAR',
  'GERENCIAR_NIVEL_ACESSO',
  'TRANSFERIR_RECOLHER',
  'APROVAR_EXCLUSAO',
] as const;

export type AcaoNoDocumento = (typeof ACOES_NO_DOCUMENTO)[number];

/** O mesmo, num Dossiê. `GERENCIAR_DOSSIES`: editar os dados, encerrar, reabrir e remover. */
export const ACOES_NO_DOSSIE = [
  'GERENCIAR_DOSSIES',
  'CLASSIFICAR',
  'GERENCIAR_NIVEL_ACESSO',
] as const satisfies readonly PermissaoDoDepartamento[];

export type AcaoNoDossie = (typeof ACOES_NO_DOSSIE)[number];

/**
 * O mesmo, num Arquivo. `GERENCIAR_ARQUIVOS`: editar os dados, encerrar e reabrir, também por um
 * departamento adicional com Edição. As demais são só do departamento dono.
 */
export const ACOES_NO_ARQUIVO = [
  'GERENCIAR_ARQUIVOS',
  'REMOVER',
  'MUDAR_DEPARTAMENTOS',
  'GERENCIAR_NIVEL_ACESSO',
] as const;

export type AcaoNoArquivo = (typeof ACOES_NO_ARQUIVO)[number];

export interface Permissao extends DefinicaoDePermissao {
  readonly codigo: CodigoPermissao;
}

/**
 * Tudo o que um perfil pode permitir (ADR 0006). É a única lista: a API confere o acesso por
 * estes códigos e a web mostra estes nomes. Permissão nova entra só aqui.
 */
export const PERMISSOES: readonly Permissao[] = LISTA;

/** As permissões de um escopo que aparecem no Modo de uso, na ordem da matriz e com o nome dele. */
export function permissoesVisiveis(
  escopo: Escopo,
  modoUso: ModoUso,
): readonly (Pick<Permissao, 'codigo'> & TextoDePermissao)[] {
  return PERMISSOES.filter((p) => p.escopo === escopo && p.modos.includes(modoUso)).map(
    ({ codigo, rotulo, descricao, noRed }) => ({
      codigo,
      ...(modoUso === 'RED' && noRed ? noRed : { rotulo, descricao }),
    }),
  );
}

/**
 * Uma permissão pelo nome que a pessoa conhece no Modo de uso. A que não aparece nele, mas continua
 * guardada em um perfil, diz onde vale: sem isso, quem usa o RED não saberia do que se trata.
 */
export function nomeDaPermissao(codigo: CodigoPermissao, modoUso: ModoUso): string {
  const permissao = PERMISSOES.find((p) => p.codigo === codigo);
  if (!permissao) return codigo;
  if (!permissao.modos.includes(modoUso)) return `${permissao.rotulo} (só no ${permissao.modos.join(' e no ')})`;
  return (modoUso === 'RED' ? permissao.noRed : undefined)?.rotulo ?? permissao.rotulo;
}

/** O que se faz com a conta de outra pessoa. */
export type AcaoNaConta = 'desativar' | 'ativar' | 'excluir' | 'convidar';

/**
 * Das permissões da pessoa que faltam a quem age, as que impedem a ação. Desativar protege e não dá
 * acesso a ninguém: "Acessar sigilosos" não conta, e um Administrador sempre pode bloquear alguém.
 */
export function permissoesQueImpedem(
  acao: AcaoNaConta,
  faltam: readonly CodigoPermissao[],
): readonly CodigoPermissao[] {
  return acao === 'desativar' ? faltam.filter((codigo) => codigo !== 'ACESSAR_SIGILOSOS') : faltam;
}

/**
 * Ids dos perfis que toda instalação recebe pela migration. São fixos porque a empresa pode mudar
 * o nome e as permissões deles: nunca procure um perfil pronto pelo nome.
 */
export const PERFIL_PRONTO = {
  ADMINISTRADOR: '15391a86-b358-4449-8d05-ccb232a39b31',
  AUDITOR: '3bb95945-7210-4adb-b628-c48c0617b1bc',
  GESTOR_DOCUMENTAL: '1007c0cf-ec1b-40eb-8074-1c21ff238d50',
  PROTOCOLISTA: '0af3b3e8-391f-40e0-bac8-f48feba37a3f',
  CONSULTA: 'f27f0b63-793b-4f66-885e-25aa99cd8830',
} as const;

/** Item de `GET /perfis`. */
export interface PerfilDto {
  readonly id: string;
  readonly nome: string;
  readonly escopo: Escopo;
  readonly descricao: string | null;
  /** Todas as que o perfil tem, inclusive as que o Modo de uso atual não mostra. */
  readonly permissoes: readonly CodigoPermissao[];
  /** Quantas pessoas o têm, inclusive as inativas. */
  readonly pessoas: number;
}

/** Corpo de `POST /perfis`. */
export interface CriarPerfilInput {
  readonly nome: string;
  /** Não muda depois. */
  readonly escopo: Escopo;
  readonly descricao?: string | null;
  readonly permissoes: readonly CodigoPermissao[];
}

/**
 * Corpo de `PATCH /perfis/:id`; só o que vier muda. Em `permissoes` vai a lista inteira, com as que o
 * Modo de uso não mostra: a API não as muda no RED, mas a empresa pode ter acabado de ir para o GED.
 */
export type AlterarPerfilInput = Partial<Omit<CriarPerfilInput, 'escopo'>>;

/** Por que alguém não altera nem remove um perfil. */
export type ImpedimentoDeEdicao = 'SO_SUPER_ADMIN' | 'PERFIL_PROPRIO' | 'FALTAM_PERMISSOES';

/** `GET /perfis/edicao`: o que a pessoa conectada pode mudar na matriz. */
export interface EdicaoDePerfisDto {
  /** Por id do perfil; ausente, pode alterar e remover. */
  readonly impedimentos: Readonly<Record<string, ImpedimentoDeEdicao>>;
  /** As que ela não põe nem tira de perfil nenhum: não as tem em todo lugar onde o perfil vale. */
  readonly permissoesQueFaltam: readonly CodigoPermissao[];
}

/** Id do perfil → as permissões dele que faltam a quem está conectado. Ausente: pode conceder. */
export type FaltaPorPerfil = Readonly<Record<string, readonly CodigoPermissao[]>>;

/** `GET /perfis/concessao`: quais perfis a pessoa conectada pode dar ou retirar. */
export interface ConcessaoDto {
  readonly empresa: FaltaPorPerfil;
  /** Por id do departamento, só aqueles em que ela tem um perfil. */
  readonly departamentos: Readonly<Record<string, FaltaPorPerfil>>;
  /** Nos demais departamentos, igual em todos. */
  readonly demaisDepartamentos: FaltaPorPerfil;
}
