import type { AuthTokensResponse, JwtPayload, MeResponseDto, ModoUso, PermissaoDaEmpresa } from '@ged/types';
import type { SessionDepartment } from '@/lib/active-department';
import type { SessionError } from '@/lib/session-expiry';

export type {
  AuthTokensResponse,
  JwtPayload,
  UserDto,
  UpdateUserPayload,
  ModoUso,
  ModoUsoDto,
  DepartmentDto,
  DepartmentListItemDto,
  UpsertDepartmentInput,
  PessoaFisicaDto,
  PhysicalPersonDto,
  EnderecoDto,
  AddressDto,
  TelefoneDto,
  PhoneDto,
  AuditLogDto,
  PaginatedResult,
  MeResponseDto,
  CompanyDto,
  UpsertCompanyInput,
  CompanyAddressDto,
  UpsertCompanyAddressInput,
  CompanyAddressType,
  CompanyPhoneDto,
  UpsertCompanyPhoneInput,
  CompanyPhoneType,
  CompanyEmailDto,
  UpsertCompanyEmailInput,
  CompanyEmailType,
  CompanyCnaeDto,
  UpsertCompanyCnaeInput,
  SubscriptionDto,
  UpsertSubscriptionInput,
  RecordPaymentInput,
  SubscriptionStatus,
  SubscriptionPaymentDto,
  DestinacaoFinal,
  ClasseDto,
  ClasseResumo,
  TipoDocumentalDto,
  TipoDocumentalResumo,
  CreateTipoDocumentalInput,
  UpdateTipoDocumentalInput,
  UpsertClasseInput,
  TemporalidadeDto,
  PublishTemporalidadeInput,
  UnidadePrazo,
  EventoInicio,
  DossieDto,
  DossieStatus,
  ReabrirInput,
  SituacaoDocumento,
  UpsertDossieInput,
  DossieQuery,
  ArquivoDto,
  ArquivoStatus,
  CreateArquivoInput,
  UpdateArquivoInput,
  ArquivoQuery,
  SuporteArquivo,
  DepartamentoParaCompartilharDto,
  ResponsavelArquivoDto,
  EnderecamentoDto,
  CreateEnderecamentoInput,
  UpdateEnderecamentoInput,
  NivelEnderecamento,
  NivelAcesso,
  DocumentFase,
  OrigemDocumento,
  DocumentDto,
  ArquivosIndicadoresDto,
  DocumentosIndicadoresDto,
  DossiesIndicadoresDto,
  FiltroValidade,
  DocumentoNaLixeiraDto,
  ExcluirDocumentInput,
  ExclusaoPendenteDto,
  SolicitarExclusaoInput,
  RecusarExclusaoInput,
  DocumentoProtocoladoDto,
  UploadDocumentInput,
  UpdateDocumentInput,
  DocumentQuery,
  PublicDocumentDto,
  RegisterAccessInput,
  RegisterAccessResult,
  TipoDocumento,
  PaginatedPublicDocuments,
  DashboardFaseCounts,
  DashboardNivelAcessoCounts,
  DashboardDestinacaoFinalCounts,
  DashboardDocumentosPorMes,
  DashboardSummaryDto,
  DashboardSummaryRedDto,
  DashboardSummaryGedDto,
  DashboardDepartamentoCount,
  LogoBackground,
  SystemAppearanceDto,
  UpdateSystemAppearanceInput,
  SystemAppearanceAdminDto,
  PortalAppearanceDto,
  UpdatePortalAppearanceInput,
  PortalAppearanceAdminDto,
  ClassificarDocumentosInput,
  ClassificacaoEmLoteResult,
  DocumentoNaFilaDto,
  DossieNaFilaDto,
  ImpedimentoClassificacao,
  ItemNaoClassificado,
  SituacaoNaFila,
} from '@ged/types';
export {
  SUBSCRIPTION_STATUS,
  MAX_ITENS_POR_LOTE,
  DESTINACAO_FINAL,
  UNIDADE_PRAZO,
  EVENTO_INICIO,
  NIVEL_ACESSO,
  DOCUMENT_FASE,
  ORIGEM_DOCUMENTO,
  ARQUIVO_STATUS,
  SUPORTE_ARQUIVO,
  NIVEL_ENDERECAMENTO,
  DOSSIE_STATUS,
  SITUACAO_DOCUMENTO,
  isNivelAcesso,
} from '@ged/types';

export interface SystemVersionDto {
  readonly appName: string;
  readonly version: string;
}

export interface DependencyInfo {
  readonly name: string;
  readonly version: string;
  readonly license: string;
}

/** Só o Super Admin recebe. */
export interface AdminSystemVersionDto extends SystemVersionDto {
  readonly environment: string;
  readonly startedAt: string;
  readonly nodeVersion: string;
  readonly dbVersion: string;
  readonly dbStatus: 'online' | 'offline';
  readonly redisStatus: 'online' | 'offline';
  readonly dependencies: readonly DependencyInfo[];
}

export interface SystemResourcesDto {
  readonly cpu: {
    readonly usagePercent: number;
    readonly cores: number;
  };
  readonly memory: {
    readonly usagePercent: number;
    readonly totalBytes: number;
    readonly usedBytes: number;
    readonly freeBytes: number;
  };
  readonly disk: {
    readonly available: boolean;
    readonly usagePercent: number | null;
    readonly totalBytes: number | null;
    readonly usedBytes: number | null;
  };
}

export interface LoginFormData {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface ApiError {
  message: string;
  statusCode: number;
  code: string;
  /** Dados do erro, em alguns casos: por exemplo, os itens que impediram um lote. */
  details?: unknown;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message: string;
  timestamp: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: JwtPayload['role'];
  accessToken: AuthTokensResponse['accessToken'];
  refreshToken: AuthTokensResponse['refreshToken'];
  expiresIn: AuthTokensResponse['expiresIn'];
  /** O que `GET /auth/me` respondeu no login. */
  perfil: MeResponseDto;
  /** O departamento que a pessoa usou por último neste dispositivo. */
  lastDepartmentId?: string;
}

// next-auth module augmentation — expõe campos customizados em session.user
declare module 'next-auth' {
  interface Session {
    /** Preenchido pelo callback `jwt` quando o refresh token morre (ver `lib/auth.ts`). */
    error?: SessionError;
    user: {
      id?: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role?: string;
      accessToken?: string;
      refreshToken?: string;
      expiresIn?: number;
      /** O que o perfil da empresa permite; todas, no Super Admin. */
      permissoesDaEmpresa?: PermissaoDaEmpresa[];
      modoUso?: ModoUso;
      departamentoAtivo?: SessionDepartment | null;
      /** Em que a pessoa trabalhava e já não pode, até escolher outro. */
      departamentoPerdido?: SessionDepartment | null;
      temDepartamentos?: boolean;
      veDepartamentoInativo?: boolean;
    };
  }
}
