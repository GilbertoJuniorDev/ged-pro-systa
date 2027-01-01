import type {
  AcaoNoArquivo,
  AcaoNoDocumento,
  AcaoNoDossie,
  DepartamentoAdicionalDto,
  DepartamentoAdicionalInput,
  PermissaoDaEmpresa,
  PermissaoDoDepartamento,
} from './perfis';

export * from './perfis';
export * from './gestao-documental';

export interface JwtPayload {
  sub: string;
  email: string;
  /** Lido do banco a cada pedido, nunca do token. O que os demais podem fazer vem dos perfis. */
  superAdmin: boolean;
  /**
   * O Departamento ativo que a tela informou no pedido (`CABECALHO_DEPARTAMENTO_ATIVO`), sem conferir.
   * Nunca vem do token. Serve só ao Documento sem departamento.
   */
  departamentoAtivoId?: string;
}

/** Cabeçalho em que a web diz o Departamento ativo. A API só o aceita se a pessoa tem perfil nele. */
export const CABECALHO_DEPARTAMENTO_ATIVO = 'X-Departamento-Ativo';

/**
 * `error.details.recusa` do 401 dado antes de o pedido chegar à rota, por falta de um token de acesso
 * em dia. Só este garante que nada foi feito, e por isso só ele pode ser repetido.
 */
export const RECUSA_DO_TOKEN = 'TOKEN_DE_ACESSO';

/**
 * `error.details.recusa` de uma lista, um total ou um cadastro do Acervo pedido em `departamentoId` num
 * departamento em que a pessoa não pode trabalhar: sem acesso, inativo ou inexistente. A tela decide por
 * este código, nunca pelo texto.
 */
export const RECUSA_DE_DEPARTAMENTO = 'DEPARTAMENTO_NAO_PERMITIDO';

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    name: string;
  };
}

export interface PerfilResumoDto {
  readonly id: string;
  readonly nome: string;
}

export interface UserDto {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  /** A conta da Systa: tem acesso a tudo e não recebe perfis. */
  readonly superAdmin: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly perfilEmpresa: PerfilResumoDto | null;
  readonly departamentos: readonly {
    readonly departamentoId: string;
    readonly perfil: PerfilResumoDto;
  }[];
  /** O Convite de quem ainda não criou a senha e por isso não entra. Nulo: a conta já tem senha. */
  readonly convite: ConvitePendenteDto | null;
  /** Data e hora do último login. Nulo: nenhum registrado. */
  readonly ultimoAcessoEm: string | null;
}

export interface ConvitePendenteDto {
  /** O servidor de e-mail aceitou a mensagem com o link atual. Falso: é preciso reenviar. */
  readonly enviado: boolean;
  readonly expiraEm: string;
  readonly vencido: boolean;
}

/** O que um link de Convite ainda permite. Só `VALIDO` cria a senha. */
export const SITUACAO_DO_CONVITE = {
  VALIDO: 'VALIDO',
  VENCIDO: 'VENCIDO',
  USADO: 'USADO',
  /** Nunca existiu, foi trocado por outro ou a conta não está ativa: a resposta não diz qual. */
  INVALIDO: 'INVALIDO',
} as const;

export type SituacaoDoConvite = (typeof SITUACAO_DO_CONVITE)[keyof typeof SITUACAO_DO_CONVITE];

/** Resposta de `POST /convites/verificar` e `error.details` da recusa em `POST /convites/aceitar`. */
export interface SituacaoDoConviteDto {
  readonly situacao: SituacaoDoConvite;
}

/** Os perfis de uma pessoa, no cadastro e na edição. O que não é enviado fica como está. */
export interface PerfisDoUsuarioInput {
  /** `null` = nenhum. */
  readonly perfilEmpresaId?: string | null;
  /** A lista inteira: o departamento que faltar é retirado. */
  readonly departamentos?: readonly { readonly departamentoId: string; readonly perfilId: string }[];
}

export interface UpdateUserPayload extends PerfisDoUsuarioInput {
  readonly name?: string;
}

/**
 * Ícones e cores de destaque do departamento: listas fechadas, validadas pela API. O valor é
 * gravado no banco: acrescente à vontade, mas não renomeie nem retire um existente.
 */
export const DEPARTMENT_ICONS = [
  'calculadora', 'moedas', 'cartao', 'recibo', 'banco', 'grafico',
  'pessoas', 'cracha', 'acordo', 'capelo', 'estetoscopio', 'coracao',
  'balanca', 'martelo', 'contrato', 'documento', 'pasta', 'arquivo',
  'caixa', 'carrinho', 'caminhao', 'armazem', 'fabrica', 'capacete',
  'ferramenta', 'engrenagem', 'computador', 'servidor', 'escudo', 'cadeado',
  'chave', 'megafone', 'paleta', 'camera', 'atendimento', 'telefone',
  'envelope', 'calendario', 'maleta', 'livro', 'globo', 'mapa',
  'folha', 'lampada', 'raio', 'talheres', 'aviao', 'carro',
] as const;

export type DepartmentIcon = (typeof DEPARTMENT_ICONS)[number];

export const DEPARTMENT_COLORS = [
  'violeta', 'azul', 'ciano', 'verde', 'oliva', 'ambar', 'vermelho', 'magenta',
] as const;

export type DepartmentColor = (typeof DEPARTMENT_COLORS)[number];

export interface DepartmentDto {
  readonly id: string;
  readonly nome: string;
  /** Sigla única; prefixa o código dos Arquivos novos ("FIN-2026-001"). */
  readonly sigla: string;
  readonly descricao: string | null;
  /** `null` = ícone neutro. */
  readonly icone: DepartmentIcon | null;
  /** `null` = cor neutra. */
  readonly cor: DepartmentColor | null;
  readonly isActive: boolean;
  /** A quem recorrer; nulo quando não há. Não dá permissão nenhuma. */
  readonly responsavel: ResponsavelDoDepartamentoDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ResponsavelDoDepartamentoDto {
  readonly id: string;
  readonly nome: string;
  /** Falso: foi desativado depois de indicado. */
  readonly ativo: boolean;
}

/** O que ainda usa um departamento e impede a remoção dele: só o tipo de coisa, nunca quais. */
export const USOS_DO_DEPARTAMENTO = {
  PESSOAS: 'pessoas com perfil nele',
  ARQUIVOS: 'Arquivos',
  DOSSIES: 'Dossiês',
  DOCUMENTOS: 'Documentos, inclusive na Lixeira',
  COMPARTILHAMENTOS: 'itens compartilhados com ele',
  CLASSES: 'Classes restritas a ele',
  ATOS: 'Guias, Termos ou Listagens de eliminação',
} as const;

export type UsoDoDepartamento = keyof typeof USOS_DO_DEPARTAMENTO;

/** `details` da recusa 409 ao remover um departamento em uso. */
export interface DepartamentoEmUsoDetails {
  readonly usos: readonly UsoDoDepartamento[];
}

/** Item de `GET /departments`. */
export interface DepartmentListItemDto extends DepartmentDto {
  /** Usuários vinculados. */
  readonly usuariosCount: number;
  /** Documentos do departamento fora da Lixeira. */
  readonly documentosCount: number;
  /** Já há Arquivo: a sigla não muda mais. */
  readonly siglaBloqueada: boolean;
}

export interface UpsertDepartmentInput {
  readonly nome: string;
  readonly sigla: string;
  readonly descricao?: string | null;
  readonly icone?: DepartmentIcon | null;
  readonly cor?: DepartmentColor | null;
  readonly responsavelId?: string | null;
  readonly isActive?: boolean;
}

export interface PessoaFisicaDto {
  readonly id: string;
  readonly userId: string;
  readonly nome: string;
  readonly sobrenome: string;
  /** Só dígitos; nulo quando não informado. */
  readonly cpf: string | null;
}

export type PhysicalPersonDto = PessoaFisicaDto;

/**
 * Tudo o que o sistema grava na Auditoria. A lista é fechada de propósito: uma ação ou um tipo de
 * item novo entra aqui, e a web só compila depois de lhe dar um nome em português. Registros
 * antigos podem trazer outros nomes, por isso `AuditLogDto` continua com texto livre.
 */
export const AUDIT_ACTIONS = [
  'LOGIN',
  'LOGOUT',
  'CRIAR_USUARIO',
  'ATUALIZAR_USUARIO',
  'DELETAR_USUARIO',
  'REENVIAR_CONVITE',
  'ACEITAR_CONVITE',
  'CONCEDER_PERFIL',
  'TROCAR_PERFIL',
  'RETIRAR_PERFIL',
  'CRIAR_PERFIL',
  'ATUALIZAR_PERFIL',
  'REMOVER_PERFIL',
  'CRIAR_DEPARTAMENTO',
  'ATUALIZAR_DEPARTAMENTO',
  'DELETAR_DEPARTAMENTO',
  'CRIAR_DOCUMENTO',
  'ATUALIZAR_DOCUMENTO',
  'CLASSIFICAR_DOCUMENTO',
  'TRANSFERIR_DOCUMENTO',
  'RECOLHER_DOCUMENTO',
  'ADOTAR_TEMPORALIDADE_VIGENTE',
  'AVALIAR_DOSSIE',
  'AVALIAR_DOCUMENTO',
  'ENVIAR_PARA_AVALIACAO',
  'MANTER_NA_AVALIACAO',
  'REGISTRAR_GUIA_TRANSFERENCIA',
  'REGISTRAR_TERMO_RECOLHIMENTO',
  'MONTAR_LISTAGEM',
  'APROVAR_LISTAGEM',
  'RECUSAR_LISTAGEM',
  'PUBLICAR_EDITAL',
  'CANCELAR_LISTAGEM',
  'EXECUTAR_LISTAGEM',
  'ELIMINAR_DOSSIE',
  'ELIMINAR_DOCUMENTO',
  'EXCLUIR_DOCUMENTO',
  'RESTAURAR_DOCUMENTO',
  'PURGAR_DOCUMENTO',
  'SOLICITAR_EXCLUSAO_DOCUMENTO',
  'APROVAR_EXCLUSAO_DOCUMENTO',
  'RECUSAR_EXCLUSAO_DOCUMENTO',
  'CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO',
  'CRIAR_DOSSIE',
  'ATUALIZAR_DOSSIE',
  'CLASSIFICAR_DOSSIE',
  'ENCERRAR_DOSSIE',
  'REABRIR_DOSSIE',
  'DELETAR_DOSSIE',
  'CRIAR_ARQUIVO',
  'ATUALIZAR_ARQUIVO',
  'ENCERRAR_ARQUIVO',
  'REABRIR_ARQUIVO',
  'REMOVER_ARQUIVO',
  'ELEVAR_NIVEL_ACESSO_EM_CASCATA',
  'CRIAR_ENDERECAMENTO',
  'ATUALIZAR_ENDERECAMENTO',
  'REMOVER_ENDERECAMENTO',
  'CRIAR_CLASSE',
  'ATUALIZAR_CLASSE',
  'DELETAR_CLASSE',
  'PUBLICAR_TEMPORALIDADE',
  'CRIAR_TIPO_DOCUMENTAL',
  'ATUALIZAR_TIPO_DOCUMENTAL',
  'EXCLUIR_TIPO_DOCUMENTAL',
  'TROCAR_MODO_USO',
  'company.created',
  'company.updated',
  'company.avaliacao.updated',
  'company.address.created',
  'company.address.updated',
  'company.address.deleted',
  'company.phone.created',
  'company.phone.updated',
  'company.phone.deleted',
  'company.email.created',
  'company.email.updated',
  'company.email.deleted',
  'company.cnae.created',
  'company.cnae.updated',
  'company.cnae.deleted',
  'subscription.created',
  'subscription.updated',
  'subscription.payment_recorded',
  'subscription.status_changed',
  'system_appearance.colors_updated',
  'system_appearance.logo_updated',
  'system_appearance.logo_removed',
  'portal_appearance.updated',
  'portal_appearance.logo_updated',
  'portal_appearance.logo_removed',
  'ATUALIZAR_CONFIGURACAO',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ENTITIES = [
  'User',
  'Perfil',
  'Department',
  'Document',
  'Dossie',
  'Arquivo',
  'Enderecamento',
  'Classe',
  'Temporalidade',
  'TipoDocumental',
  'Ato',
  'ListagemEliminacao',
  'company',
  'address',
  'phone',
  'email',
  'cnae',
  'subscription',
  'appearance_settings',
  'portal_appearances',
  'SystemSetting',
] as const;

export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

export interface AuditLogDto {
  readonly id: string;
  /**
   * O registro é de um Documento Sigiloso que a pessoa não pode abrir: vêm só quem, o quê e quando, e
   * `entidadeId`, `dadosAnteriores` e `dadosNovos` são nulos.
   */
  readonly itemSigiloso: boolean;
  readonly usuarioId: string | null;
  /** De quem agiu. */
  readonly usuarioNome: string | null;
  readonly acao: string;
  readonly entidade: string | null;
  readonly entidadeId: string | null;
  /** De quem sofreu o ato, quando o item é um usuário. Nulo também quando nenhum registro guardou o nome. */
  readonly pessoaNome: string | null;
  readonly ipCliente: string | null;
  readonly userAgent: string | null;
  readonly dadosAnteriores: Record<string, unknown> | null;
  readonly dadosNovos: Record<string, unknown> | null;
  readonly createdAt: string;
}

export interface PaginatedResult<T> {
  readonly data: T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

/** Um departamento em que a pessoa pode trabalhar, com o que ela pode fazer nele agora. */
export interface DepartamentoDoUsuarioDto
  extends Pick<DepartmentDto, 'id' | 'nome' | 'sigla' | 'icone' | 'cor'> {
  /** O perfil dela nele; nulo em quem só chega por "Acessar todos os departamentos". */
  readonly perfil: PerfilResumoDto | null;
  /** Tudo o que pode nele: o que vem do perfil e o que vem de acessar todos. */
  readonly permissoes: readonly PermissaoDoDepartamento[];
}

/** `GET /auth/me`: o perfil do usuário, lido do banco a cada pedido. */
export interface MeResponseDto extends JwtPayload {
  /** O que o perfil da empresa permite agora; todas, no Super Admin. */
  readonly permissoesDaEmpresa: PermissaoDaEmpresa[];
  /** Só os não inativos, por nome. */
  readonly departamentos: readonly DepartamentoDoUsuarioDto[];
  /** Há departamento inativo cujos itens a pessoa vê: abre por link o que ele guarda, só para leitura. */
  readonly veDepartamentoInativo: boolean;
  readonly modoUso: ModoUso;
}

// ── Modo de uso (RED/GED) da instância ───────────────────────────────

export const MODO_USO = {
  RED: 'RED',
  GED: 'GED',
} as const;

export type ModoUso = (typeof MODO_USO)[keyof typeof MODO_USO];

/** `GET /modo-uso`. */
export interface ModoUsoDto {
  readonly modoUso: ModoUso;
  /** ISO 8601; null enquanto o modo nunca foi trocado. */
  readonly modoAlteradoEm: string | null;
}

/** `GET /public/modo-uso`, sem login: o modo e mais nada. */
export interface PublicModoUsoDto {
  readonly modoUso: ModoUso;
}

/** `PATCH /modo-uso` — RED → GED com a permissão de trocar modo; GED → RED só Super Admin. */
export interface TrocarModoUsoInput {
  readonly modoUso: ModoUso;
}

// ── Company (Pessoa Jurídica) — singleton ─────────────────────────────

export interface CompanyDto {
  readonly id: string;
  readonly cnpj: string;
  readonly razaoSocial: string;
  readonly nomeFantasia: string | null;
  readonly nomeEmpresarial: string | null;
  readonly inscricaoEstadual: string | null;
  readonly matriz: boolean;
  readonly dataAbertura: string | null;
  readonly porte: string | null;
  readonly naturezaJuridicaCodigo: string | null;
  readonly naturezaJuridicaDescricao: string | null;
  readonly situacaoCadastral: string | null;
  readonly situacaoCadastralData: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertCompanyInput {
  readonly cnpj: string;
  readonly razaoSocial: string;
  readonly nomeFantasia?: string | null;
  readonly nomeEmpresarial?: string | null;
  readonly inscricaoEstadual?: string | null;
  readonly matriz?: boolean;
  readonly dataAbertura?: string | null;
  readonly porte?: string | null;
  readonly naturezaJuridicaCodigo?: string | null;
  readonly naturezaJuridicaDescricao?: string | null;
  readonly situacaoCadastral?: string | null;
  readonly situacaoCadastralData?: string | null;
}

// ── Company sub-recursos: Address / Phone / Email / CNAE ──────────────

export type CompanyAddressType = 'RESIDENCIAL' | 'COMERCIAL' | 'OUTRO';

export interface CompanyAddressDto {
  readonly id: string;
  readonly companyId: string;
  readonly tipo: CompanyAddressType;
  readonly logradouro: string;
  readonly numero: string;
  readonly complemento: string | null;
  readonly bairro: string;
  readonly cidade: string;
  readonly estado: string;
  readonly cep: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertCompanyAddressInput {
  readonly tipo: CompanyAddressType;
  readonly logradouro: string;
  readonly numero: string;
  readonly complemento?: string | null;
  readonly bairro: string;
  readonly cidade: string;
  readonly estado: string;
  readonly cep: string;
}

export type CompanyPhoneType = 'CELULAR' | 'RESIDENCIAL' | 'COMERCIAL';

export interface CompanyPhoneDto {
  readonly id: string;
  readonly companyId: string;
  readonly tipo: CompanyPhoneType;
  readonly numero: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertCompanyPhoneInput {
  readonly tipo: CompanyPhoneType;
  readonly numero: string;
}

export type CompanyEmailType = 'PRINCIPAL' | 'FINANCEIRO' | 'COMERCIAL' | 'OUTRO';

export interface CompanyEmailDto {
  readonly id: string;
  readonly companyId: string;
  readonly tipo: CompanyEmailType;
  readonly endereco: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertCompanyEmailInput {
  readonly tipo: CompanyEmailType;
  readonly endereco: string;
}

export interface CompanyCnaeDto {
  readonly id: string;
  readonly companyId: string;
  readonly codigo: string;
  readonly descricao: string;
  readonly principal: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertCompanyCnaeInput {
  readonly codigo: string;
  readonly descricao: string;
  readonly principal?: boolean;
}

// ── Subscription — singleton ──────────────────────────────────────────

export const SUBSCRIPTION_STATUS = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  CANCELLED: 'CANCELLED',
  OVERDUE: 'OVERDUE',
  TRIAL: 'TRIAL',
} as const;

export type SubscriptionStatus =
  (typeof SUBSCRIPTION_STATUS)[keyof typeof SUBSCRIPTION_STATUS];

export interface SubscriptionDto {
  readonly id: string;
  readonly status: SubscriptionStatus;
  readonly planName: string | null;
  readonly valor: string;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly nextBillingDate: string | null;
  readonly lastPaymentDate: string | null;
  readonly notes: string | null;
  /** Armazenamento contratado em GB (só Super Admin). */
  readonly armazenamentoContratado: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertSubscriptionInput {
  readonly status?: SubscriptionStatus;
  readonly planName?: string | null;
  readonly valor: string;
  readonly startDate: string;
  readonly endDate?: string | null;
  readonly nextBillingDate?: string | null;
  readonly notes?: string | null;
  readonly armazenamentoContratado?: number | null;
}

export interface RecordPaymentInput {
  readonly paidAt: string;
  readonly nextBillingDate?: string | null;
}

export interface SubscriptionPaymentDto {
  readonly id: string;
  readonly subscriptionId: string;
  readonly paidAt: string;
  readonly nextBillingDate: string | null;
  readonly valor: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

// ── GED — Plano de Classificação (Classe) e Temporalidade versionada ──

export const DESTINACAO_FINAL = {
  GUARDA_PERMANENTE: 'GUARDA_PERMANENTE',
  ELIMINACAO: 'ELIMINACAO',
} as const;

export type DestinacaoFinal = (typeof DESTINACAO_FINAL)[keyof typeof DESTINACAO_FINAL];

export const UNIDADE_PRAZO = {
  MESES: 'MESES',
  ANOS: 'ANOS',
} as const;

export type UnidadePrazo = (typeof UNIDADE_PRAZO)[keyof typeof UNIDADE_PRAZO];

export const EVENTO_INICIO = {
  ENCERRAMENTO_DOSSIE: 'ENCERRAMENTO_DOSSIE',
  DATA_DOCUMENTO: 'DATA_DOCUMENTO',
} as const;

export type EventoInicio = (typeof EVENTO_INICIO)[keyof typeof EVENTO_INICIO];

// Por que a API recusou criar, alterar ou remover uma Classe (`error.details.recusa`). A tela
// decide por este código, nunca pelo texto da mensagem.
export const RECUSA_DE_CLASSE = {
  CODIGO_DUPLICADO: 'CODIGO_DUPLICADO',
  NAO_ENCONTRADA: 'NAO_ENCONTRADA',
  MAE_NAO_ENCONTRADA: 'MAE_NAO_ENCONTRADA',
  MAE_COM_TEMPORALIDADE: 'MAE_COM_TEMPORALIDADE',
  CICLO: 'CICLO',
  TEM_FILHAS: 'TEM_FILHAS',
  TEM_TEMPORALIDADE: 'TEM_TEMPORALIDADE',
  EM_USO: 'EM_USO',
} as const;

export type RecusaDeClasse = (typeof RECUSA_DE_CLASSE)[keyof typeof RECUSA_DE_CLASSE];

export interface RecusaDeClasseDetails {
  readonly recusa: RecusaDeClasse;
}

export interface ClasseDto {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly descricao: string | null;
  readonly isActive: boolean;
  readonly classeMaeId: string | null;
  // Vazio = a Classe vale para todos os departamentos.
  readonly departamentoIds: readonly string[];
  // Só Classe folha recebe Dossiês/Documentos e tem Temporalidade.
  readonly folha: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// Classe embutida nas respostas (código + nome para listas e filtros).
export interface ClasseResumo {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
}

// Tipo documental: lista controlada mantida pelo administrador, escolhida ao Protocolar.
export interface TipoDocumentalDto {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string | null;
  // Inativo: some da escolha ao Protocolar, mas continua nos documentos que o usam.
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TipoDocumentalResumo {
  readonly id: string;
  readonly nome: string;
}

export interface CreateTipoDocumentalInput {
  readonly nome: string;
  readonly descricao?: string | null;
}

export interface UpdateTipoDocumentalInput {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly isActive?: boolean;
}

export interface UpsertClasseInput {
  readonly codigo: string;
  readonly nome: string;
  readonly descricao?: string | null;
  readonly isActive?: boolean;
  readonly classeMaeId?: string | null;
  readonly departamentoIds?: readonly string[];
}

export interface TemporalidadeDto {
  readonly id: string;
  readonly classeId: string;
  readonly versao: number;
  readonly prazoCorrente: number;
  readonly prazoIntermediario: number;
  readonly unidade: UnidadePrazo;
  readonly eventoInicio: EventoInicio;
  readonly destinacao: DestinacaoFinal;
  readonly baseLegal: string | null;
  readonly observacao: string | null;
  // 'YYYY-MM-DD'
  readonly vigenteDesde: string;
  readonly criadoPor: string | null;
  // Nome de quem publicou, só no histórico; nulo quando o usuário foi removido.
  readonly publicadaPor?: string | null;
  readonly createdAt: string;
}

export interface PublishTemporalidadeInput {
  readonly prazoCorrente: number;
  readonly prazoIntermediario: number;
  readonly unidade: UnidadePrazo;
  readonly eventoInicio: EventoInicio;
  readonly destinacao: DestinacaoFinal;
  readonly baseLegal?: string | null;
  readonly observacao?: string | null;
  readonly vigenteDesde?: string;
}

// ── GED — Dossiê ────────────────────────────────────────────────────────

export const DOSSIE_STATUS = {
  ABERTO: 'ABERTO',
  ENCERRADO: 'ENCERRADO',
} as const;

export type DossieStatus = (typeof DOSSIE_STATUS)[keyof typeof DOSSIE_STATUS];

export interface DossieDto {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string | null;
  // Muda só por PATCH /dossies/:id/encerrar e /reabrir.
  readonly status: DossieStatus;
  readonly dataAbertura: string;
  // Encerramento: inicia a contagem por ENCERRAMENTO_DOSSIE; nula enquanto aberto.
  readonly dataEncerramento: string | null;
  readonly departamentoId: string;
  readonly arquivoId: string | null;
  // Só na lista; nulo também quando o usuário não pode abrir o Arquivo.
  readonly arquivo?: Pick<ArquivoDto, 'id' | 'codigo' | 'nome' | 'status'> | null;
  readonly nivelAcesso: NivelAcesso;
  readonly interessadoNome: string | null;
  // CPF/CNPJ só com dígitos.
  readonly interessadoDocumento: string | null;
  readonly classeId: string | null;
  // Versão da Temporalidade fixada no encerramento; nula enquanto aberto. Ausente no RED.
  readonly temporalidadeId?: string | null;
  // Só os Documentos que a pessoa vê.
  readonly documentsCount: number;
  // O que a pessoa conectada pode fazer nele.
  readonly acoes: readonly AcaoNoDossie[];
  /** O departamento dele está inativo: só leitura. Vem ao menos no item aberto sozinho. */
  readonly departamentoInativo?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ── GED — Fila Classificar documentos ───────────────────────────────────
// Dossiês e Documentos avulsos sem Classe: no GED não contam prazo nem podem ser
// transferidos. GET /classificar-documentos/{dossies,documentos}; POST /classificar-documentos.

export interface ClassificarDocumentosInput {
  readonly classeId: string;
  readonly dossieIds?: readonly string[];
  readonly documentIds?: readonly string[];
  // Adotado só por Documentos ainda sem departamento.
  readonly departamentoId?: string;
}

export interface ClassificacaoEmLoteResult {
  readonly dossiesClassificados: number;
  readonly documentosClassificados: number;
  // Os que ficaram de fora, com o motivo; os demais foram classificados.
  readonly itensNaoClassificados: readonly ItemNaoClassificado[];
}

// Limite de Dossiês, e também de Documentos, num lote.
export const MAX_ITENS_POR_LOTE = 200;

/** O maior nome de uma pessoa, no cadastro e na edição. */
export const NOME_PESSOA_MAX = 120;

/** A regra de toda senha que a pessoa cria, na API e na tela. */
export const SENHA_MIN = 8;
export const SENHA_FORTE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;

/** Por quantos dias vale o link de um Convite. */
export const CONVITE_VALIDADE_DIAS = 7;

// Por que um item da fila, que a pessoa vê, não pode ser classificado agora. SEM_PERMISSAO: falta
// "Classificar" no departamento dele. SEM_ALCANCE: não tem departamento, e a pessoa não pode dar-lhe um.
// ITENS_DO_DOSSIE: não diz quais itens nem por quê, porque a pessoa pode não vê-los.
export const IMPEDIMENTO_CLASSIFICACAO = {
  SEM_PERMISSAO: 'SEM_PERMISSAO',
  SEM_ALCANCE: 'SEM_ALCANCE',
  FORA_DA_CORRENTE: 'FORA_DA_CORRENTE',
  ITENS_DO_DOSSIE: 'ITENS_DO_DOSSIE',
  DOSSIE_ENCERRADO: 'DOSSIE_ENCERRADO',
  ARQUIVO_ENCERRADO: 'ARQUIVO_ENCERRADO',
} as const;

export type ImpedimentoClassificacao =
  (typeof IMPEDIMENTO_CLASSIFICACAO)[keyof typeof IMPEDIMENTO_CLASSIFICACAO];

export interface SituacaoNaFila {
  // Nulo: pode ser classificado. Num lote, o impedido fica de fora e os demais são classificados.
  readonly impedimento: ImpedimentoClassificacao | null;
  // Dias de calendário sem Classe; 0 = desde hoje.
  readonly diasSemClasse: number;
}

export type DossieNaFilaDto = DossieDto & SituacaoNaFila;
// Sem `acoes`: na fila, quem diz se a pessoa pode classificar é o `impedimento`.
export type DocumentoNaFilaDto = Omit<DocumentDto, 'acoes'> & SituacaoNaFila;

export interface ItemNaoClassificado {
  readonly tipo: 'dossie' | 'documento';
  readonly id: string;
  readonly motivo: string;
}

// `error.details` do lote em que nenhum item pôde ser classificado.
export interface LoteRecusadoDetails {
  readonly itensNaoClassificados: readonly ItemNaoClassificado[];
}

export interface UpsertDossieInput {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly departamentoId: string;
  readonly arquivoId?: string | null;
  readonly nivelAcesso?: NivelAcesso;
  readonly interessadoNome?: string | null;
  readonly interessadoDocumento?: string | null;
  // Classe folha do Plano de Classificação, disponível ao departamento do Dossiê.
  readonly classeId?: string;
}

export interface DossieQuery {
  readonly departamentoId: string;
  readonly arquivoId?: string;
  readonly classeId?: string;
  // Só Dossiês com Classe.
  readonly comClasse?: boolean;
  readonly semArquivo?: boolean;
  readonly status?: DossieStatus;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

// GET /dossies/indicadores: como ArquivosIndicadoresDto, para a lista de Dossiês.
export interface DossiesIndicadoresDto {
  readonly total: number;
  readonly abertos: number;
  readonly encerrados: number;
  // Algum Dossiê do departamento (ou dos avulsos) tem Classe, com ou sem filtros: no RED é o
  // que faz a coluna "Categoria" existir.
  readonly usaClasse: boolean;
}

// ── GED — Endereçamento ─────────────────────────────────────────────────

// Do nível mais externo para o mais interno.
export const NIVEL_ENDERECAMENTO = {
  PREDIO: 'PREDIO',
  SALA: 'SALA',
  ESTANTE: 'ESTANTE',
  PRATELEIRA: 'PRATELEIRA',
  CAIXA: 'CAIXA',
} as const;

export type NivelEnderecamento = (typeof NIVEL_ENDERECAMENTO)[keyof typeof NIVEL_ENDERECAMENTO];

export interface EnderecamentoDto {
  readonly id: string;
  readonly nivel: NivelEnderecamento;
  readonly nome: string;
  readonly paiId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateEnderecamentoInput {
  readonly nivel: NivelEnderecamento;
  readonly nome: string;
  readonly paiId?: string | null;
}

export interface UpdateEnderecamentoInput {
  readonly nome?: string;
  readonly paiId?: string | null;
}

// ── GED — Arquivo ───────────────────────────────────────────────────────

export const ARQUIVO_STATUS = {
  ABERTO: 'ABERTO',
  ENCERRADO: 'ENCERRADO',
} as const;

export type ArquivoStatus = (typeof ARQUIVO_STATUS)[keyof typeof ARQUIVO_STATUS];

export const SUPORTE_ARQUIVO = {
  FISICO: 'FISICO',
  DIGITAL: 'DIGITAL',
  HIBRIDO: 'HIBRIDO',
} as const;

export type SuporteArquivo = (typeof SUPORTE_ARQUIVO)[keyof typeof SUPORTE_ARQUIVO];

/** `GET /documents/opcoes-de-acesso`: o que escolher ao mudar o Nível de acesso de um Documento. */
export interface OpcoesDeAcessoDto {
  /** Os ativos, para liberar um Restrito. */
  readonly departamentos: readonly { readonly id: string; readonly nome: string }[];
  /** As contas ativas, para liberar um Sigiloso; o e-mail distingue os homônimos. */
  readonly pessoas: readonly { readonly id: string; readonly nome: string; readonly email: string }[];
  /** Quem abre os Sigilosos do departamento pelo perfil, sem precisar ser liberado. */
  readonly abremSigilosos: readonly { readonly id: string; readonly nome: string }[];
}

// Usuário que responde pelo Arquivo (também a lista de opções do campo).
export interface ResponsavelArquivoDto {
  readonly id: string;
  readonly nome: string;
}

// `GET /arquivos/departamentos`: os ativos, com que se pode compartilhar um Arquivo.
export interface DepartamentoParaCompartilharDto {
  readonly id: string;
  readonly nome: string;
}

export interface ArquivoDto {
  readonly id: string;
  readonly codigo: string;
  readonly ano: number;
  readonly sequencia: number;
  readonly nome: string;
  readonly descricao: string | null;
  readonly status: ArquivoStatus;
  readonly nivelAcesso: NivelAcesso;
  readonly dataEncerramento: string | null;
  readonly encerradoPorId: string | null;
  readonly enderecamentoId: string | null;
  readonly suporte: SuporteArquivo;
  readonly responsavel: ResponsavelArquivoDto | null;
  readonly dataAbertura: string;
  readonly departamentoId: string;
  // Nome do dono: o Arquivo pode ter sido liberado por um departamento a que o usuário não tem acesso.
  readonly departamentoNome: string;
  // Com quem o departamento dono o compartilha, por nome.
  readonly departamentosAdicionais: readonly DepartamentoAdicionalDto[];
  // Só os Dossiês que o usuário pode abrir, no departamento pedido na consulta, se houver um.
  readonly dossiesCount: number;
  // Há algum Dossiê, de qualquer departamento, inclusive os que o usuário não pode abrir: a API recusa remover o Arquivo.
  readonly temDossies: boolean;
  // O que a pessoa conectada pode fazer nele.
  readonly acoes: readonly AcaoNoArquivo[];
  /** O departamento dele está inativo: só leitura. Vem ao menos no item aberto sozinho. */
  readonly departamentoInativo?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateArquivoInput {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  readonly responsavelId?: string | null;
  readonly dataAbertura?: string;
  readonly departamentoId: string;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly nivelAcesso?: NivelAcesso;
}

export interface UpdateArquivoInput {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  readonly responsavelId?: string | null;
  readonly dataAbertura?: string;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly nivelAcesso?: NivelAcesso;
}

export interface ArquivoQuery {
  readonly departamentoId: string;
  // Arquivos guardados neste local do Endereçamento ou em qualquer sublocal.
  readonly enderecamentoId?: string;
  readonly status?: ArquivoStatus;
  readonly ano?: number;
  readonly nivelAcesso?: readonly NivelAcesso[];
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

// GET /arquivos/indicadores: totais gerais dos mesmos filtros e acesso da lista, sem página.
// Cada um conta o que a lista traz ao ser filtrada por ele, com os demais filtros mantidos:
// Total, Abertos e Encerrados trocam o filtro de Status; Confidenciais, o de Nível de acesso.
export interface ArquivosIndicadoresDto {
  readonly total: number;
  readonly abertos: number;
  readonly encerrados: number;
  // Restritos e Sigilosos.
  readonly confidenciais: number;
}

// ── GED — Document ──────────────────────────────────────────────────────

export const NIVEL_ACESSO = {
  PUBLICO: 'PUBLICO',
  RESTRITO: 'RESTRITO',
  SIGILOSO: 'SIGILOSO',
} as const;

export type NivelAcesso = (typeof NIVEL_ACESSO)[keyof typeof NIVEL_ACESSO];

const NIVEIS_ACESSO: readonly string[] = Object.values(NIVEL_ACESSO);

export function isNivelAcesso(value: string): value is NivelAcesso {
  return NIVEIS_ACESSO.includes(value);
}

// Fundamento: por que um Documento é Restrito ou Sigiloso. Lista fechada; "Outro" pede um texto.
export const FUNDAMENTO = {
  DADOS_PESSOAIS: 'DADOS_PESSOAIS',
  SEGREDO_COMERCIAL: 'SEGREDO_COMERCIAL',
  SIGILO_PROFISSIONAL_OU_LEGAL: 'SIGILO_PROFISSIONAL_OU_LEGAL',
  INFORMACAO_ESTRATEGICA: 'INFORMACAO_ESTRATEGICA',
  OUTRO: 'OUTRO',
} as const;

export type Fundamento = (typeof FUNDAMENTO)[keyof typeof FUNDAMENTO];

export const FUNDAMENTO_LABEL: Readonly<Record<Fundamento, string>> = {
  DADOS_PESSOAIS: 'Contém dados pessoais',
  SEGREDO_COMERCIAL: 'Segredo comercial',
  SIGILO_PROFISSIONAL_OU_LEGAL: 'Sigilo profissional ou legal',
  INFORMACAO_ESTRATEGICA: 'Informação estratégica da empresa',
  OUTRO: 'Outro',
};

export const FUNDAMENTO_TEXTO_MAX = 200;

export const DOCUMENT_FASE = {
  CORRENTE: 'CORRENTE',
  INTERMEDIARIA: 'INTERMEDIARIA',
  PERMANENTE: 'PERMANENTE',
} as const;

export type DocumentFase = (typeof DOCUMENT_FASE)[keyof typeof DOCUMENT_FASE];

// Origem do Documento: nasceu digital ou é a digitalização de um original físico.
export const ORIGEM_DOCUMENTO = {
  NATO_DIGITAL: 'NATO_DIGITAL',
  DIGITALIZADO: 'DIGITALIZADO',
} as const;

export type OrigemDocumento = (typeof ORIGEM_DOCUMENTO)[keyof typeof ORIGEM_DOCUMENTO];

// Situação (só no RED): Arquivado quando o Dossiê ou o Arquivo do Documento foi encerrado.
export const SITUACAO_DOCUMENTO = {
  ATIVO: 'ATIVO',
  ARQUIVADO: 'ARQUIVADO',
} as const;

export type SituacaoDocumento = (typeof SITUACAO_DOCUMENTO)[keyof typeof SITUACAO_DOCUMENTO];

// Reabrir Dossiê ou Arquivo exige motivo (fica na auditoria).
export interface ReabrirInput {
  readonly motivo: string;
}

// Filtro por Validade: no dia do vencimento ainda é válido; sem Validade, também.
export const FILTRO_VALIDADE = {
  VALIDOS: 'VALIDOS',
  VENCIDOS: 'VENCIDOS',
} as const;

export type FiltroValidade = (typeof FILTRO_VALIDADE)[keyof typeof FILTRO_VALIDADE];

// GET /documents/indicadores: totais gerais dos mesmos filtros e acesso da lista, sem página.
// Cada um conta o que a lista traz ao ser filtrada por ele, com os demais filtros mantidos:
// Total, Válidos e Vencidos trocam o filtro de Validade; Confidenciais, o de Nível de acesso.
export interface DocumentosIndicadoresDto {
  readonly total: number;
  readonly validos: number;
  readonly vencidos: number;
  // Restritos e Sigilosos.
  readonly confidenciais: number;
  // Algum Documento do departamento (ou dos avulsos) tem Classe, com ou sem filtros: no RED é
  // o que faz a coluna "Categoria" existir, sem ir e vir a cada página ou busca.
  readonly usaClasse: boolean;
}

export interface DocumentDto {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string | null;
  readonly validade: string | null;
  // Validade anterior a hoje, pela regra do servidor. Não a recalcule na tela.
  readonly vencido: boolean;
  // O que a pessoa pode fazer neste Documento, já decidido pela API.
  readonly acoes: readonly AcaoNoDocumento[];
  /** O departamento dele está inativo: só leitura. Vem ao menos no item aberto sozinho. */
  readonly departamentoInativo?: boolean;
  // Só na listagem: o Dossiê, se o usuário pode abri-lo.
  readonly dossie?: { readonly id: string; readonly nome: string } | null;
  // Só no detalhe: nome do departamento, mesmo inativo ou um a que o usuário não pertence.
  readonly departamentoNome?: string | null;
  // Só na listagem de um departamento: o nome do dono, se o Documento foi compartilhado com ele.
  readonly compartilhadoPor?: string | null;
  // Na listagem e no detalhe: nome de quem protocolou. Nulo se o usuário foi removido ou não há registro.
  readonly protocoladoPor?: string | null;
  // Só no detalhe: o id de quem protocolou, para não ficar de fora por engano ao torná-lo Sigiloso.
  readonly protocoladoPorId?: string | null;
  readonly nivelAcesso: NivelAcesso;
  // Nulo no Público e, nos demais, se nunca foi informado.
  readonly fundamento: Fundamento | null;
  // Só com o Fundamento "Outro".
  readonly fundamentoTexto: string | null;
  readonly departamentoId: string | null;
  // Classe própria (documento avulso) ou, para documento em Dossiê, a Classe do Dossiê.
  readonly classeId: string | null;
  readonly classe: ClasseResumo | null;
  readonly dossieId: string | null;
  // Protocolo (AAAA/NNNNNN) e SHA-256 do Conteúdo; hash nulo só em documento antigo sem backfill.
  readonly numeroProtocolo: string;
  readonly hashSha256: string | null;
  readonly dataDocumento: string;
  // Nula em documento antigo ("não informado").
  readonly origem: OrigemDocumento | null;
  // Nulo em documento antigo ("não informado").
  readonly tipoDocumentalId: string | null;
  readonly tipoDocumental: TipoDocumentalResumo | null;
  readonly interessadoNome: string | null;
  readonly interessadoDocumento: string | null;
  // Campos do ciclo de vida: presentes só no modo GED (a API os omite no RED).
  // Versão da Temporalidade fixada no Documento — base dos vencimentos.
  readonly temporalidadeId?: string | null;
  readonly temporalidadeVersao?: number | null;
  readonly destinacao?: DestinacaoFinal | null;
  readonly fase?: DocumentFase;
  // Desde quando o Documento está na Fase atual.
  readonly faseDesde?: string;
  readonly vencimentoCorrente?: string | null;
  readonly vencimentoIntermediario?: string | null;
  // Estado derivado pelo módulo de ciclo de vida.
  readonly aptoTransferencia?: boolean;
  readonly aguardandoDestinacao?: boolean;
  // Situação: presente só no modo RED (a API a omite no GED, onde vale a Fase).
  readonly situacao?: SituacaoDocumento;
  readonly arquivoNome: string;
  readonly arquivoMimeType: string;
  readonly arquivoTamanho: number;
  readonly isActive: boolean;
  readonly destaque: boolean;
  readonly exigeCadastro: boolean;
  // Com quem o departamento dono o compartilha, por nome. Só no detalhe: nas listas vem vazio.
  readonly departamentosAdicionais: readonly DepartamentoAdicionalDto[];
  readonly acessoUsuarioIds: string[];
  // Pedido de exclusão aguardando aprovação (GED): o selo "Exclusão pendente".
  readonly exclusaoPendente: ExclusaoPendenteDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ExclusaoPendenteDto {
  readonly solicitadaEm: string;
  // Nulo se o usuário que pediu foi removido.
  readonly solicitadaPor: string | null;
  readonly motivo: string;
}

// POST /documents. `jaRegistrado`: o mesmo envio já tinha criado este Documento, e nada mudou agora.
export interface DocumentoProtocoladoDto extends DocumentDto {
  readonly jaRegistrado: boolean;
}

export interface UploadDocumentInput {
  // Gerado por quem envia e repetido ao tentar de novo: o mesmo envio registra um Documento só.
  readonly envioId?: string;
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly validade?: string | null;
  readonly nivelAcesso?: NivelAcesso;
  // Obrigatório se o Documento nasce Restrito (o padrão) ou Sigiloso; em Público não existe.
  readonly fundamento?: Fundamento;
  readonly fundamentoTexto?: string;
  readonly departamentoId?: string;
  readonly classeId?: string;
  readonly dossieId?: string | null;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly accessUserIds?: string[];
  readonly dataDocumento?: string;
  readonly origem: OrigemDocumento;
  readonly tipoDocumentalId: string;
  readonly interessadoNome?: string;
  readonly interessadoDocumento?: string;
}

export interface UpdateDocumentInput {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly validade?: string | null;
  readonly nivelAcesso?: NivelAcesso;
  // Obrigatório ao mudar para Restrito ou Sigiloso; mudar para Público o apaga.
  readonly fundamento?: Fundamento;
  readonly fundamentoTexto?: string;
  // Muda o documento de departamento, ou lhe dá o primeiro: exige protocolar no novo.
  readonly departamentoId?: string;
  readonly classeId?: string;
  readonly dossieId?: string | null;
  readonly isActive?: boolean;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly accessUserIds?: string[];
}

export interface DocumentQuery {
  readonly departamentoId?: string;
  readonly dossieId?: string;
  readonly semDossie?: boolean;
  readonly classeId?: string;
  readonly fase?: DocumentFase;
  readonly nivelAcesso?: NivelAcesso;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

// Lixeira: Documento excluído, restaurável até a purga definitiva (30 dias).
export interface DocumentoNaLixeiraDto {
  readonly id: string;
  readonly nome: string;
  readonly numeroProtocolo: string;
  readonly arquivoNome: string;
  readonly departamentoId: string | null;
  readonly nivelAcesso: NivelAcesso;
  readonly excluidoEm: string;
  readonly motivoExclusao: string;
  // Nulo se o usuário que excluiu foi removido.
  readonly excluidoPor: string | null;
  readonly purgaEm: string;
  // O que a pessoa pode fazer nele, já decidido pela API.
  readonly acoes: readonly AcaoNoDocumento[];
}

export interface ExcluirDocumentInput {
  readonly motivo: string;
}

// Pedido de exclusão (GED) e recusa: ambos exigem motivo.
export type SolicitarExclusaoInput = ExcluirDocumentInput;
export type RecusarExclusaoInput = ExcluirDocumentInput;

// ── GED — Public Document Portal ──────────────────────────────────────

export const TIPO_DOCUMENTO = {
  CPF: 'CPF',
  CNPJ: 'CNPJ',
} as const;

export type TipoDocumento = (typeof TIPO_DOCUMENTO)[keyof typeof TIPO_DOCUMENTO];

export interface PublicDocumentDto {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string | null;
  readonly arquivoNome: string;
  readonly arquivoMimeType: string;
  readonly arquivoTamanho: number;
  // Classe do Documento avulso ou do seu Dossiê; nula quando não classificado.
  readonly classe: ClasseResumo | null;
  readonly destaque: boolean;
  readonly exigeCadastro: boolean;
  readonly createdAt: string;
}

export interface RegisterAccessInput {
  readonly email: string;
  readonly nome: string;
  readonly documento: string;
  readonly tipoDocumento: TipoDocumento;
}

export interface RegisterAccessResult {
  readonly downloadToken: string;
}

export type PaginatedPublicDocuments = PaginatedResult<PublicDocumentDto>;

// ── GED — Dashboard ─────────────────────────────────────────────────────

export interface DashboardFaseCounts {
  readonly corrente: number;
  readonly intermediaria: number;
  readonly permanente: number;
}

export interface DashboardNivelAcessoCounts {
  readonly publico: number;
  readonly restrito: number;
  readonly sigiloso: number;
}

export interface DashboardDestinacaoFinalCounts {
  readonly guardaPermanente: number;
  readonly eliminacao: number;
}

/** Classe própria do documento ou, em Dossiê, a do Dossiê. */
export interface DashboardClasseCount {
  readonly classeId: string;
  readonly codigo: string;
  readonly nome: string;
  readonly total: number;
}

export interface DashboardTipoDocumentalCount {
  readonly tipoDocumentalId: string;
  readonly nome: string;
  readonly total: number;
}

export interface DashboardDocumentosPorMes {
  readonly mes: string;
  readonly total: number;
}

/** Armazenamento da empresa inteira, qualquer que seja o departamento ou o alcance do usuário. */
export interface ArmazenamentoEmpresa {
  readonly usadoBytes: number;
  /** null = sem limite contratado cadastrado. */
  readonly contratadoBytes: number | null;
}

/** KPIs comuns aos dois Modos de uso. */
interface DashboardSummaryBaseDto {
  readonly totalArquivos: number;
  readonly totalDocumentos: number;
  /** Só dos documentos contados em `totalDocumentos`; ver `armazenamentoEmpresa`. */
  readonly armazenamentoTotalBytes: number;
  readonly armazenamentoEmpresa: ArmazenamentoEmpresa;
  /** KPI "Vencidos": documentos com validade anterior a hoje. */
  readonly documentosVencidos: number;
  readonly documentosPorNivelAcesso: DashboardNivelAcessoCounts;
  readonly documentosCriadosPorMes: readonly DashboardDocumentosPorMes[];
}

/** Modo RED: sem Fase, prazo nem Destinação. */
export interface DashboardSummaryRedDto extends DashboardSummaryBaseDto {
  readonly modoUso: typeof MODO_USO.RED;
  /** KPI "Confidenciais": documentos Restritos + Sigilosos. */
  readonly documentosConfidenciais: number;
  /** Só os tipos com documentos, do maior para o menor. */
  readonly documentosPorTipoDocumental: readonly DashboardTipoDocumentalCount[];
  readonly documentosSemTipoDocumental: number;
}

/** Modo GED: KPIs do ciclo de vida (mesmas regras do módulo de ciclo de vida da API). */
export interface DashboardSummaryGedDto extends DashboardSummaryBaseDto {
  readonly modoUso: typeof MODO_USO.GED;
  // Itens da fila Classificar documentos: Dossiês sem Classe + Documentos avulsos sem Classe.
  readonly itensPendentesClassificacao: number;
  readonly documentosAptosTransferencia: number;
  readonly documentosAguardandoDestinacao: number;
  readonly documentosPorFase: DashboardFaseCounts;
  readonly documentosPorDestinacaoFinal: DashboardDestinacaoFinalCounts;
  /** Só as Classes com documentos, da maior para a menor. */
  readonly documentosPorClasse: readonly DashboardClasseCount[];
  /** Documentos, avulsos ou em Dossiê, sem Classe; os itens da fila são `itensPendentesClassificacao`. */
  readonly documentosSemClasse: number;
}

/** Resumo do Dashboard: o conjunto de KPIs depende do Modo de uso (`modoUso`). */
export type DashboardSummaryDto = DashboardSummaryRedDto | DashboardSummaryGedDto;

/**
 * As pendências de um departamento na seleção. Cada número é o total da lista que a pessoa abre nele;
 * nulo: ela não abre essa lista, ou a lista não existe no Modo de uso.
 */
export interface PendenciasDoDepartamentoDto {
  readonly departamentoId: string;
  /** Documentos com a Validade expirada, da lista de Documentos. */
  readonly vencidos: number | null;
  /** Só no GED: Dossiês e Documentos avulsos da fila Classificar documentos. */
  readonly paraClassificar: number | null;
}

// ── Appearance — customização visual do sistema e do portal público ────
// (ambas singleton, single-tenant — mesma lógica de Company/Subscription)

/** Fundo a que um Logo se destina. */
export const LOGO_BACKGROUND = { LIGHT: 'light', DARK: 'dark' } as const;
export type LogoBackground = (typeof LOGO_BACKGROUND)[keyof typeof LOGO_BACKGROUND];

/** Formatos aceitos no envio. A API confere o conteúdo; a tela, só o tipo que o navegador declara. */
export const LOGO_MIME_TYPES = ['image/png', 'image/webp'] as const;
export const LOGO_FORMAT_MESSAGE =
  'Formato não aceito: envie o Logo em PNG ou WebP. SVG e JPEG não são aceitos.';

/**
 * Logos enviados. Com um só, `hasLogo` é true e ele vale para os dois fundos: a API o serve
 * qualquer que seja o fundo pedido.
 */
export interface LogoPresenceDto {
  readonly hasLogo: boolean;
  readonly hasLightLogo: boolean;
  readonly hasDarkLogo: boolean;
  readonly logoVersion: number;
}

export interface SystemAppearanceDto extends LogoPresenceDto {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
  readonly updatedAt: string;
}

export interface UpdateSystemAppearanceInput {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
  readonly useDefaultTheme: boolean;
}

// *AdminDto — exclusivos do admin autenticado (`GET /admin/appearance/*`), que precisa
// do valor CRU salvo no banco (inclusive a flag `useDefaultTheme`) para poder restaurar
// a última cor customizada ao desmarcar o checkbox "Usar tema padrão". A flag NÃO entra
// em SystemAppearanceDto/PortalAppearanceDto: essas alimentam o endpoint público
// (`GET /public/appearance/*`), que devolve o valor EFETIVO já resolvido.
export interface SystemAppearanceAdminDto extends SystemAppearanceDto {
  readonly useDefaultTheme: boolean;
}

export interface PortalAppearanceDto extends LogoPresenceDto {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
  readonly heroTitle: string;
  readonly heroSubtitle: string;
  readonly footerMessage: string;
  readonly updatedAt: string;
}

export interface PortalAppearanceAdminDto extends PortalAppearanceDto {
  readonly useDefaultTheme: boolean;
}

export interface UpdatePortalAppearanceInput {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly backgroundColor: string;
  readonly heroTitle: string;
  readonly heroSubtitle: string;
  readonly footerMessage: string;
  readonly useDefaultTheme: boolean;
}


/** Nome do produto em telas, títulos de página, e-mails e documentação da API. */
export const PRODUCT_NAME = 'Systa GED Pro';

/** Aviso de direitos dos rodapés (telas, Portal e e-mails). */
export const COPYRIGHT_NOTICE = '© 2026 Systa Marketing e Tecnologia';

/**
 * Paleta padrão (marca Systa, ADR 0004), do Sistema e do Portal. Fonte única: API, entidades
 * do banco, fallback de SSR e formulários do admin leem daqui. Só as migrations repetem os
 * valores, porque uma migration é um registro do passado. Do fundo só o matiz (violeta) é usado.
 */
export const DEFAULT_PALETTE = {
  primaryColor: '#5b1fa6',
  secondaryColor: '#e6339f',
  backgroundColor: '#f6f1fd',
} as const;

// Defaults da aparência — compartilhados entre o fallback de SSR
// (apps/web/src/lib/appearance.ts), a API e os formulários do admin.

export const DEFAULT_SYSTEM_APPEARANCE = {
  ...DEFAULT_PALETTE,
  hasLogo: false,
  hasLightLogo: false,
  hasDarkLogo: false,
  logoVersion: 0,
} as const satisfies Omit<SystemAppearanceDto, 'updatedAt'>;

export const DEFAULT_PORTAL_APPEARANCE = {
  ...DEFAULT_PALETTE,
  hasLogo: false,
  hasLightLogo: false,
  hasDarkLogo: false,
  logoVersion: 0,
  heroTitle: 'Portal de Documentos Públicos',
  heroSubtitle:
    'Consulte e baixe documentos disponibilizados publicamente. Busque por nome, filtre por classe e acesse o conteúdo em poucos cliques.',
  footerMessage:
    'Portal público de consulta e download de documentos. Alguns arquivos exigem um cadastro rápido antes do download.',
} as const satisfies Omit<PortalAppearanceDto, 'updatedAt'>;
