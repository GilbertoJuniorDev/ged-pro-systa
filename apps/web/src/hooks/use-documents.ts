'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DepartamentoAdicionalInput, OpcoesDeAcessoDto } from '@ged/types';
import { apiClient } from '../lib/api-client';
import { downloadFile } from '../lib/download';
import { mensagemDaFalhaNoDownload } from '../lib/falha-no-download';
import type {
  Fundamento,
  NivelAcesso,
  DocumentDto,
  DocumentoProtocoladoDto,
  DocumentFase,
  DocumentosIndicadoresDto,
  FiltroValidade,
  ExcluirDocumentInput,
  OrigemDocumento,
  UpdateDocumentInput,
} from '../types';
import { invalidarAcervo } from './invalidar-acervo';
import { anterioresDoDepartamento } from './no-departamento-ativo';
import { useActiveDepartment } from './use-active-department';

export interface DocumentFilters {
  /** Sem ele, não há consulta: a API o exige em toda lista e todo total. */
  departamentoId: string | undefined;
  dossieId?: string;
  semDossie?: boolean;
  /** Traz também os Documentos sem departamento. */
  incluirSemDepartamento?: boolean;
  /** Deixa de fora os compartilhados com o departamento: o que está pendente neles é do dono. */
  soDoDono?: boolean;
  classeId?: string;
  fase?: DocumentFase;
  /** Só os aptos para transferência (GED). */
  aptoTransferencia?: boolean;
  /** Um ou mais níveis. */
  nivelAcesso?: readonly NivelAcesso[];
  validade?: FiltroValidade;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedDocuments {
  data: DocumentDto[];
  total: number;
  page: number;
  limit: number;
}

export interface UploadDocumentPayload {
  file: File;
  /** Repetido ao tentar de novo: a API registra um Documento só. */
  envioId?: string;
  nome?: string;
  descricao?: string | null;
  validade?: string | null;
  nivelAcesso?: NivelAcesso;
  fundamento?: Fundamento;
  fundamentoTexto?: string;
  departamentoId: string;
  classeId?: string;
  dossieId?: string | null;
  destaque?: boolean;
  exigeCadastro?: boolean;
  departamentosAdicionais?: DepartamentoAdicionalInput[];
  accessUserIds?: string[];
  // Protocolo: data do documento ('YYYY-MM-DD'), Tipo documental, origem e Interessado
  // (CPF/CNPJ só dígitos).
  dataDocumento?: string;
  tipoDocumentalId: string;
  origem: OrigemDocumento;
  interessadoNome?: string;
  interessadoDocumento?: string;
}

function buildQueryString(filters: Partial<DocumentFilters>): string {
  const params = new URLSearchParams();
  if (filters.departamentoId) params.set('departamentoId', filters.departamentoId);
  if (filters.dossieId) params.set('dossieId', filters.dossieId);
  if (filters.semDossie) params.set('semDossie', 'true');
  if (filters.incluirSemDepartamento) params.set('incluirSemDepartamento', 'true');
  if (filters.soDoDono) params.set('soDoDono', 'true');
  if (filters.classeId) params.set('classeId', filters.classeId);
  if (filters.fase) params.set('fase', filters.fase);
  if (filters.aptoTransferencia) params.set('aptoTransferencia', 'true');
  if (filters.nivelAcesso) params.set('nivelAcesso', filters.nivelAcesso.join(','));
  if (filters.validade) params.set('validade', filters.validade);
  if (filters.search) params.set('search', filters.search);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useDocuments(filters: DocumentFilters) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['documents', filters],
    queryFn: () =>
      apiClient.get<PaginatedDocuments>(`/documents${buildQueryString(filters)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!filters.departamentoId,
  });
}

type FiltroDeConteudo = Pick<DocumentFilters, 'search' | 'page' | 'limit'>;

/** Os Documentos de um Dossiê, seja qual for o departamento dele: não é a lista do Departamento ativo. */
export function useDocumentosDoDossie(dossieId: string, filtro: FiltroDeConteudo) {
  const { data: session } = useSession();
  const { departmentId } = useActiveDepartment();

  return useQuery({
    queryKey: ['documents', 'do-dossie', dossieId, filtro, departmentId],
    queryFn: () =>
      apiClient.get<PaginatedDocuments>(`/documents/do-dossie/${dossieId}${buildQueryString(filtro)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken,
  });
}

/**
 * Totais gerais dos filtros da lista, iguais em qualquer página. Ao trocar de filtro no departamento, `data` segue
 * com os anteriores (`isPlaceholderData`) até os novos chegarem: não os mostre como atuais.
 */
export function useDocumentosIndicadores(filters: Omit<DocumentFilters, 'page' | 'limit'>) {
  const { data: session } = useSession();

  return useQuery({
    queryKey: ['documents', 'indicadores', filters],
    queryFn: () =>
      apiClient.get<DocumentosIndicadoresDto>(`/documents/indicadores${buildQueryString(filters)}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!filters.departamentoId,
    placeholderData: anterioresDoDepartamento(filters.departamentoId),
  });
}

export function useDocument(id: string | undefined) {
  const { data: session } = useSession();
  const { departmentId } = useActiveDepartment();

  return useQuery({
    // O que se pode fazer num Documento sem departamento depende do Departamento ativo.
    queryKey: ['documents', 'detail', id, departmentId],
    queryFn: () =>
      apiClient.get<DocumentDto>(`/documents/${id}`, {
        token: session?.user?.accessToken,
      }),
    enabled: !!session?.user?.accessToken && !!id,
  });
}

/**
 * Protocolar. `progresso` (0 a 100) é do ficheiro; a falha é da tela, que guarda o digitado. Sem `avisar`, quem
 * envia vários avisa uma vez só.
 */
export function useUploadDocument({ avisar = true }: { readonly avisar?: boolean } = {}) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [progresso, setProgresso] = useState(0);

  const mutation = useMutation({
    onMutate: () => setProgresso(0),
    mutationFn: (payload: UploadDocumentPayload) => {
      const formData = new FormData();
      if (payload.envioId) formData.append('envioId', payload.envioId);
      if (payload.nome) formData.append('nome', payload.nome);
      if (payload.descricao) formData.append('descricao', payload.descricao);
      if (payload.validade) formData.append('validade', payload.validade);
      if (payload.nivelAcesso) formData.append('nivelAcesso', payload.nivelAcesso);
      if (payload.fundamento) formData.append('fundamento', payload.fundamento);
      if (payload.fundamentoTexto) formData.append('fundamentoTexto', payload.fundamentoTexto);
      formData.append('departamentoId', payload.departamentoId);
      if (payload.classeId) formData.append('classeId', payload.classeId);
      if (payload.dossieId) formData.append('dossieId', payload.dossieId);
      if (payload.destaque !== undefined) formData.append('destaque', String(payload.destaque));
      if (payload.exigeCadastro !== undefined) formData.append('exigeCadastro', String(payload.exigeCadastro));
      formData.append('origem', payload.origem);
      formData.append('tipoDocumentalId', payload.tipoDocumentalId);
      if (payload.dataDocumento) formData.append('dataDocumento', payload.dataDocumento);
      if (payload.interessadoNome) formData.append('interessadoNome', payload.interessadoNome);
      if (payload.interessadoDocumento) {
        formData.append('interessadoDocumento', payload.interessadoDocumento);
      }
      // `[]` suffix (not a bare repeated key): the API's multer stack (multer -> append-field)
      // only turns a repeated *bare* key into an array starting from its 2nd occurrence — a
      // single value stays a raw string, which would fail CreateDocumentDto's
      // `@IsUUID('all', { each: true })`. The `field[]` suffix always yields an array, even
      // for exactly one value (verified against append-field@1.0.0, the version this repo's
      // multer@1.4.5-lts.x pulls in) — and a single value is the common case here (e.g. a
      // Sigiloso document with only the acting user granted).
      // O índice junta o tipo ao departamento dele.
      payload.departamentosAdicionais?.forEach(({ departamentoId, tipo }, i) => {
        formData.append(`departamentosAdicionais[${i}][departamentoId]`, departamentoId);
        if (tipo) formData.append(`departamentosAdicionais[${i}][tipo]`, tipo);
      });
      if (payload.accessUserIds) {
        payload.accessUserIds.forEach((id) => formData.append('accessUserIds[]', id));
      }

      // Por último: os campos chegam à API antes do Conteúdo.
      formData.append('arquivo', payload.file);

      return apiClient.upload<DocumentoProtocoladoDto>('/documents', formData, {
        token: session?.user?.accessToken,
        onProgress: setProgresso,
      });
    },
    onSuccess: ({ numeroProtocolo }) => {
      invalidarAcervo(queryClient);
      // Também para quem saiu da tela antes da resposta, e não verá o comprovante.
      if (avisar) toast.success(`Documento protocolado: ${numeroProtocolo}`);
    },
  });

  return { ...mutation, progresso };
}

export function useUpdateDocument() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateDocumentInput }) =>
      apiClient.patch<DocumentDto>(`/documents/${id}`, payload, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Documento atualizado com sucesso!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao atualizar documento';
      toast.error(message);
    },
  });
}

/**
 * O que escolher ao mudar o Nível de acesso, num departamento ou, sem ele, num Documento sem
 * departamento. A API só responde a quem pode mudá-lo: `enabled` diz se a pessoa pode.
 */
export function useOpcoesDeAcesso(departamentoId: string | null, enabled: boolean) {
  const { data: session } = useSession();
  const { departmentId } = useActiveDepartment();

  return useQuery({
    queryKey: ['documents', 'opcoes-de-acesso', departamentoId, departmentId],
    queryFn: () =>
      apiClient.get<OpcoesDeAcessoDto>(
        `/documents/opcoes-de-acesso${departamentoId === null ? '' : `?departamentoId=${departamentoId}`}`,
        { token: session?.user?.accessToken },
      ),
    enabled: enabled && !!session?.user?.accessToken,
  });
}

export function useDeleteDocument() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  // Exclusão direta (RED): manda o documento para a Lixeira, com motivo.
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string } & ExcluirDocumentInput) =>
      apiClient.request<void>(`/documents/${id}`, {
        method: 'DELETE',
        body: { motivo },
        token: session?.user?.accessToken,
      }),
    onSuccess: (_data, { id }) => {
      invalidarAcervo(queryClient, id);
      toast.success('Documento enviado para a Lixeira');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao excluir documento';
      toast.error(message);
    },
  });
}

export function useTransferDocument() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    // Antes do fim do prazo, a API exige a justificativa.
    mutationFn: ({ id, justificativa }: { id: string; justificativa?: string }) =>
      apiClient.patch<DocumentDto>(`/documents/${id}/transferir`, justificativa ? { justificativa } : undefined, {
        token: session?.user?.accessToken,
      }),
    onSuccess: () => {
      invalidarAcervo(queryClient);
      toast.success('Documento transferido para a fase intermediária!');
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Erro ao transferir documento';
      toast.error(message);
    },
  });
}

export function useDownloadDocument() {
  const { data: session } = useSession();

  return useMutation({
    mutationFn: ({ id, filename }: { id: string; filename: string }) =>
      downloadFile(`/documents/${id}/download`, session?.user?.accessToken, filename),
    onError: (err) => toast.error(mensagemDaFalhaNoDownload(err)),
  });
}
