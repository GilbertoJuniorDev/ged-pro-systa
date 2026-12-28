import { render, screen, within } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { PERFIL_PRONTO, type PerfilDto } from '@ged/types';
import { usePerfis } from '@/hooks/use-perfis';
import { PerfisPermissoes } from './perfis-permissoes';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/hooks/use-perfis', () => ({ usePerfis: jest.fn() }));

const PERFIS: readonly PerfilDto[] = [
  { id: PERFIL_PRONTO.AUDITOR, nome: 'Auditor', escopo: 'EMPRESA', descricao: 'Consulta os registros.', permissoes: ['CONSULTAR_AUDITORIA'] },
  { id: PERFIL_PRONTO.CONSULTA, nome: 'Consulta', escopo: 'DEPARTAMENTO', descricao: null, permissoes: ['VISUALIZAR', 'BAIXAR'] },
  {
    id: PERFIL_PRONTO.GESTOR_DOCUMENTAL, nome: 'Gestor documental', escopo: 'DEPARTAMENTO', descricao: null,
    permissoes: ['VISUALIZAR', 'BAIXAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO'],
  },
];

function abrir(modoUso: 'RED' | 'GED', consulta: { data?: readonly PerfilDto[]; isError?: boolean } = { data: PERFIS }) {
  jest.mocked(useSession as jest.Mock).mockReturnValue({ data: { user: { modoUso } } });
  jest.mocked(usePerfis as jest.Mock).mockReturnValue({ isError: false, ...consulta });
  render(<PerfisPermissoes />);
}

const matriz = (nome: string) => screen.getByRole('table', { name: nome });
const colunas = (nome: string) => within(matriz(nome)).getAllByRole('columnheader').map((c) => c.textContent);

/** O que a matriz diz, por permissão, na ordem das colunas de perfil. */
function linha(tabela: string, permissao: string): (string | null)[] {
  const row = within(matriz(tabela)).getByText(permissao, { exact: true }).closest('tr');
  if (!row) throw new Error(`Permissão ${permissao} fora da matriz.`);
  return within(row).getAllByRole('cell').slice(1).map((c) => within(c).getByText(/^(Sim|Não)$/).textContent);
}

const DA_EMPRESA = 'Perfis da empresa';
const DO_DEPARTAMENTO = 'Perfis do departamento';

it('should show the perfis of the empresa and of the departamento in separate matrices', () => {
  abrir('GED');

  expect(colunas(DA_EMPRESA)).toEqual(['Permissão', 'Auditor']);
  expect(colunas(DO_DEPARTAMENTO)).toEqual(['Permissão', 'Consulta', 'Gestor documental']);
  expect(linha(DA_EMPRESA, 'Consultar Auditoria')).toEqual(['Sim']);
  expect(linha(DA_EMPRESA, 'Gerenciar departamentos')).toEqual(['Não']);
  expect(linha(DO_DEPARTAMENTO, 'Baixar')).toEqual(['Sim', 'Sim']);
  expect(linha(DO_DEPARTAMENTO, 'Aprovar exclusão')).toEqual(['Não', 'Sim']);
  expect(linha(DO_DEPARTAMENTO, 'Acessar sigilosos')).toEqual(['Não', 'Não']);
});

it('should explain each permissão and each perfil in plain words, with no code', () => {
  abrir('GED');

  expect(screen.getByText('Consulta os registros.')).toBeInTheDocument();
  expect(screen.getByText('Dar entrada de novos Documentos no Acervo.')).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/[A-Z]+_[A-Z]+|VISUALIZAR/);
});

it('should offer nothing to change', () => {
  abrir('GED');

  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('should leave out Gestão documental and use the names of the RED', () => {
  abrir('RED');

  const departamento = within(matriz(DO_DEPARTAMENTO));
  expect(departamento.queryByText('Transferir e recolher')).not.toBeInTheDocument();
  expect(departamento.queryByText('Aprovar exclusão')).not.toBeInTheDocument();
  expect(departamento.queryByText('Classificar')).not.toBeInTheDocument();
  expect(linha(DO_DEPARTAMENTO, 'Definir categoria')).toEqual(['Não', 'Sim']);
  expect(document.body.textContent).not.toMatch(/Classe|Temporalidade|Fase/);
});

it('should say when the perfis could not be loaded', () => {
  abrir('GED', { data: undefined, isError: true });

  expect(screen.getAllByText('Erro ao carregar os perfis.')).toHaveLength(2);
});
