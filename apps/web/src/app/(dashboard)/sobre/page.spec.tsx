import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiClient } from '@/lib/api-client';
import SobrePage from './page';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() } }));

const get = jest.mocked(apiClient.get);

const RESPOSTAS: Readonly<Record<string, unknown>> = {
  '/system/version': { appName: 'Systa GED Pro', version: '1.2.3' },
  '/system/version/admin': {
    appName: 'Systa GED Pro', version: '1.2.3', environment: 'production', startedAt: '2026-12-01T12:00:00.000Z',
    nodeVersion: 'v22.14.0', dbVersion: 'PostgreSQL 17.0', dbStatus: 'online', redisStatus: 'offline',
    dependencies: [{ name: 'typeorm', version: '0.3.x', license: 'MIT' }],
  },
  '/system/resources': {
    cpu: { usagePercent: 12, cores: 8 },
    memory: { usagePercent: 35, totalBytes: 100, usedBytes: 35, freeBytes: 65 },
    disk: { available: false, usagePercent: null, totalBytes: null, usedBytes: null },
  },
};

function abrirComo(superAdmin: boolean): void {
  jest.mocked(useSession as jest.Mock).mockReturnValue({ data: { user: { superAdmin, accessToken: 't' } }, status: 'authenticated' });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SobrePage />
    </QueryClientProvider>,
  );
}

const pedidos = () => [...new Set(get.mock.calls.map(([path]) => path))].sort();

beforeEach(() => {
  get.mockReset().mockImplementation((path) => Promise.resolve(RESPOSTAS[path]));
});

describe('Sobre', () => {
  it('should show anyone the product, its version and nothing about services', async () => {
    abrirComo(false);

    expect(await screen.findByText('1.2.3')).toBeInTheDocument();
    expect(screen.getAllByText('Systa GED Pro').length).toBeGreaterThan(0);
    expect(screen.getByText('© 2026 Systa Marketing e Tecnologia')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Estado dos serviços' })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/ambiente|production|node|redis|banco de dados|cpu|jwt/i);
    expect(pedidos()).toEqual(['/system/version']);
  });

  it('should show the Super Admin everything the old Versão do Sistema screen had', async () => {
    abrirComo(true);

    expect(await screen.findByRole('region', { name: 'Estado dos serviços' })).toBeInTheDocument();
    for (const cartao of ['Status dos Serviços', 'Versões dos Serviços', 'Dependências Principais', 'Monitores de Desempenho']) {
      expect(screen.getByRole('heading', { name: cartao })).toBeInTheDocument();
    }
    expect(await screen.findByText('PostgreSQL 17.0')).toBeInTheDocument();
    expect(screen.getByText('Produção')).toBeInTheDocument();
    expect(screen.getByText('typeorm')).toBeInTheDocument();
    expect(await screen.findByText('8 núcleos')).toBeInTheDocument();
    expect(pedidos()).toEqual(['/system/resources', '/system/version', '/system/version/admin']);
  });

  it('should show no support contact, old or made up', async () => {
    abrirComo(false);
    await waitFor(() => expect(get).toHaveBeenCalled());

    expect(document.body).not.toHaveTextContent(/gedpro\.com\.br|suporte|@|08h/i);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('should date the release notes on their own day, from the newest to the oldest', () => {
    abrirComo(false);

    const notas = screen.getByRole('region', { name: 'Notas de versão' });
    const titulos = [...notas.querySelectorAll('h3')].map((h) => h.textContent);
    expect(titulos[0]).toBe('Atualização mais recente');
    expect(titulos[1]).toBe('24/12/2026');
    expect(titulos[2]).toBe('20/11/2026');
    expect(titulos.at(-1)).toBe('21/05/2026');
    expect(notas).not.toHaveTextContent(/gerenciamento de documentos e categorias|jwt|token/i);
  });

  it('should tell what changes with the perfis, and that everyone signs in again', () => {
    abrirComo(false);

    const notas = screen.getByRole('region', { name: 'Notas de versão' });
    expect(notas).toHaveTextContent(/perfil em cada departamento/);
    expect(notas).toHaveTextContent(/Consulta em cada departamento que já tinha/);
    expect(notas).toHaveTextContent(/entrar de novo/);
    expect(notas).toHaveTextContent(/Convite/);
    expect(notas).toHaveTextContent(/permissões individuais, que deixam de valer/);
    expect(notas).toHaveTextContent(/Todo documento novo precisa de um departamento/);
    expect(notas).toHaveTextContent(/nem para o Super Admin/);
    expect(notas).toHaveTextContent(/os Dossiês ficam com o departamento dono/);
    expect(notas).toHaveTextContent(/link de um Dossiê ou Arquivo de outro departamento/);
    expect(notas).toHaveTextContent(/não entra mais na lista de usuários com acesso/);
    expect(notas).toHaveTextContent(/nomes de quem agiu e do usuário afetado/);
    expect(notas).toHaveTextContent(/Ativar ou desativar um usuário e mudar uma configuração/);
  });

  it('should not guess a version when the API does not answer', async () => {
    get.mockRejectedValue(new Error('fora do ar'));
    abrirComo(false);

    expect(await screen.findByText('Não foi possível consultar')).toBeInTheDocument();
  });
});
