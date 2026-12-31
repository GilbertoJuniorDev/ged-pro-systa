import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { apiClient } from '@/lib/api-client';
import { useDeleteArquivo, useEncerrarArquivo, useReabrirArquivo, useUpdateArquivo } from './use-arquivos';
import { useUpdateClasse } from './use-classes';
import { useRegistrarAto } from './use-atos';
import { useAvaliar, useEnviarParaAvaliacao, useManterComoEsta } from './use-avaliacao';
import { useClassificarEmLote } from './use-classificar-documentos';
import { useDeleteDocument, useTransferDocument, useUpdateDocument } from './use-documents';
import { useCreateDossie, useDeleteDossie, useEncerrarDossie, useReabrirDossie, useUpdateDossie } from './use-dossies';
import { useAgirNaListagem, useMontarListagem } from './use-eliminacao';
import { useAprovarExclusao } from './use-exclusao-pendente';
import { useRestaurarDocumento } from './use-lixeira';

jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { accessToken: 't' } }, status: 'authenticated' }),
}));
jest.mock('@/lib/api-client', () => ({
  ...jest.requireActual<object>('@/lib/api-client'),
  apiClient: { request: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const LISTAS = {
  arquivos: ['arquivos', {}],
  dossies: ['dossies', {}],
  documentos: ['documents', {}],
  avulsos: ['documents', { semDossie: true }],
  fila: ['classificar-documentos', 'documentos', {}],
  lixeira: ['lixeira', {}],
  dashboard: ['dashboard', 'summary', 'dep-1'],
  avaliacao: ['avaliacao', {}],
  atos: ['atos', 'itens', {}],
  listagens: ['eliminacao', 'listagens', {}],
} as const;
type Lista = keyof typeof LISTAS;

interface Caso {
  readonly ato: string;
  readonly useAto: () => { mutateAsync: (input: never) => Promise<unknown> };
  readonly input: unknown;
  readonly mudam: readonly Lista[];
}

const DOCUMENTOS = ['documentos', 'avulsos'] as const;
const motivo = 'Motivo';

const CASOS: readonly Caso[] = [
  // Os documentos do Dossiê excluído passam a avulsos, sem Classe.
  { ato: 'a Dossiê is deleted', useAto: useDeleteDossie, input: 'd1', mudam: ['arquivos', 'dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'a Dossiê is created', useAto: useCreateDossie, input: {}, mudam: ['arquivos', 'dossies', 'fila'] },
  { ato: 'a Dossiê is changed', useAto: useUpdateDossie, input: { id: 'd1', payload: {} }, mudam: ['arquivos', 'dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'a Dossiê is closed', useAto: useEncerrarDossie, input: 'd1', mudam: ['dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'a Dossiê is reopened', useAto: useReabrirDossie, input: { id: 'd1', motivo }, mudam: ['dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'an Arquivo is changed', useAto: useUpdateArquivo, input: { id: 'a1', payload: {} }, mudam: ['arquivos', 'dossies', ...DOCUMENTOS] },
  { ato: 'an Arquivo is closed', useAto: useEncerrarArquivo, input: 'a1', mudam: ['arquivos', 'dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'an Arquivo is reopened', useAto: useReabrirArquivo, input: { id: 'a1', motivo }, mudam: ['arquivos', 'dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'an Arquivo is deleted', useAto: useDeleteArquivo, input: 'a1', mudam: ['arquivos'] },
  { ato: 'a document is changed', useAto: useUpdateDocument, input: { id: 'x', payload: {} }, mudam: ['dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'a document is deleted', useAto: useDeleteDocument, input: { id: 'x', motivo }, mudam: ['dossies', ...DOCUMENTOS, 'fila', 'lixeira'] },
  { ato: 'a deletion is approved', useAto: useAprovarExclusao, input: 'x', mudam: ['dossies', ...DOCUMENTOS, 'fila', 'lixeira'] },
  { ato: 'a document is restored', useAto: useRestaurarDocumento, input: 'x', mudam: ['dossies', ...DOCUMENTOS, 'fila', 'lixeira'] },
  // Com um documento fora da Corrente, o Dossiê não pode mais receber Classe.
  { ato: 'a document is transferred', useAto: useTransferDocument, input: { id: 'x' }, mudam: [...DOCUMENTOS, 'fila'] },
  // O avaliado segue para Recolhimento ou Eliminação; o recolhido e o transferido mudam de Fase.
  { ato: 'items are evaluated', useAto: useAvaliar, input: { itens: [] }, mudam: ['avaliacao', 'atos', 'listagens', ...DOCUMENTOS] },
  { ato: 'a document is sent to Avaliação', useAto: useEnviarParaAvaliacao, input: {}, mudam: ['avaliacao', ...DOCUMENTOS] },
  { ato: 'a sent document is kept', useAto: useManterComoEsta, input: 'x', mudam: ['avaliacao', ...DOCUMENTOS] },
  { ato: 'items are transferred or collected', useAto: useRegistrarAto, input: {}, mudam: ['atos', 'avaliacao', 'dossies', ...DOCUMENTOS, 'dashboard'] },
  { ato: 'a Listagem is assembled', useAto: useMontarListagem, input: {}, mudam: ['listagens', 'avaliacao', 'atos', ...DOCUMENTOS] },
  { ato: 'a Listagem is executed', useAto: () => useAgirNaListagem('l1'), input: { ato: 'executar' }, mudam: ['listagens', 'avaliacao', 'arquivos', 'dossies', ...DOCUMENTOS, 'dashboard'] },
  { ato: 'items are classified', useAto: () => useClassificarEmLote(), input: {}, mudam: ['dossies', ...DOCUMENTOS, 'fila'] },
  { ato: 'a Classe is changed', useAto: useUpdateClasse, input: { id: 'c1', payload: {} }, mudam: [...DOCUMENTOS, 'dashboard'] },
];

beforeEach(() => {
  for (const metodo of ['request', 'post', 'patch', 'delete'] as const) {
    jest.mocked(apiClient[metodo]).mockResolvedValue({ dossiesClassificados: 1, documentosClassificados: 0 });
  }
});

it.each(CASOS)('should refresh every list it changes when $ato', async ({ useAto, input, mudam }) => {
  const client = new QueryClient();
  for (const queryKey of Object.values(LISTAS)) client.setQueryData(queryKey, { data: [] });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useAto(), { wrapper });

  await act(() => result.current.mutateAsync(input as never));

  const antigas = mudam.filter((lista) => !client.getQueryState(LISTAS[lista])?.isInvalidated);
  expect(antigas).toEqual([]);
});

it.each([
  ['documents', useDeleteDocument, { id: 'x', motivo }],
  ['dossies', useDeleteDossie, 'x'],
  ['arquivos', useDeleteArquivo, 'x'],
])('should not ask again for the open detail of what was deleted: %s', async (lista, useAto, input) => {
  const client = new QueryClient();
  const buscar = jest.fn().mockResolvedValue({});
  const abertos = [[lista, 'detail', 'x', 'dep-1'], [lista, 'detail', 'outro', 'dep-1'], [lista, {}]];
  const parar = abertos.map((queryKey) => {
    client.setQueryData(queryKey, {});
    return new QueryObserver(client, { queryKey, staleTime: Infinity, queryFn: () => buscar(queryKey) }).subscribe(jest.fn());
  });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(useAto as Caso['useAto'], { wrapper });

  await act(() => result.current.mutateAsync(input as never));

  expect(buscar.mock.calls).toEqual([[abertos[1]], [abertos[2]]]);
  expect(client.getQueryState([lista, 'detail', 'x', 'dep-1'])?.isInvalidated).toBe(true);
  for (const cancelar of parar) cancelar();
});
