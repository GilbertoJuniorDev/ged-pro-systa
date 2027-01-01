import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ItemGestaoDto, PaginaDeItens, PermissaoDoDepartamento, RegraAplicadaDto } from '@ged/types';
import { ComPerfil, perfilCom, TUDO_NO_DEPARTAMENTO } from './perfil';

export const FIN = { id: 'dept-fin', nome: 'Financeiro' };

export const REGRA: RegraAplicadaDto = {
  classeCodigo: '020.1',
  classeNome: 'Contratos',
  temporalidadeVersao: 2,
  inicioContagem: '2020-12-31',
  cumpridoEm: '2025-12-31',
  destinacaoPrevista: 'ELIMINACAO',
};

export function item(nome: string, outros: Partial<ItemGestaoDto> = {}): ItemGestaoDto {
  return {
    tipo: 'DOSSIE',
    id: `id-${nome}`,
    nome,
    numeroProtocolo: null,
    documentos: 1,
    regra: REGRA,
    avaliacao: null,
    localizacao: null,
    impedimento: null,
    ...outros,
  };
}

export const pagina = (data: readonly ItemGestaoDto[], total = data.length): PaginaDeItens => ({
  data,
  total,
  page: 1,
  limit: 20,
});

/** A sessão de quem trabalha no Financeiro, no GED. */
export const SESSAO = {
  data: { user: { id: 'u1', accessToken: 't', modoUso: 'GED', departamentoAtivo: FIN } },
  status: 'authenticated',
} as const;

export function abrirTela(tela: ReactElement, permissoes: readonly PermissaoDoDepartamento[] = TUDO_NO_DEPARTAMENTO) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ComPerfil perfil={perfilCom([{ ...FIN, permissoes }])}>{tela}</ComPerfil>
    </QueryClientProvider>,
  );
}

/** Caminho e parâmetros de cada pedido feito com `apiClient.get`. */
export const pedidos = (get: jest.Mock | jest.MockedFunction<never>, caminho: string): Record<string, string>[] =>
  (get as jest.Mock).mock.calls
    .map(([path]: [string]) => new URL(path, 'http://ged.local'))
    .filter(({ pathname }) => pathname === caminho)
    .map(({ searchParams }) => Object.fromEntries(searchParams));
