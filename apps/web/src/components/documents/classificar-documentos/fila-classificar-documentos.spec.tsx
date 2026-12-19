import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ClasseDto, DocumentDto, DossieDto } from '@/types';
import { FilaClassificarDocumentos } from './fila-classificar-documentos';
import {
  useClassificarEmLote,
  useFilaDocumentos,
  useFilaDossies,
} from '../../../hooks/use-classificar-documentos';
import { useClasses } from '../../../hooks/use-classes';
import { useDepartments } from '../../../hooks/use-departments';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('../../../hooks/use-classificar-documentos', () => ({
  useFilaDossies: jest.fn(),
  useFilaDocumentos: jest.fn(),
  useClassificarEmLote: jest.fn(),
}));
jest.mock('../../../hooks/use-classes', () => ({ useClasses: jest.fn() }));
jest.mock('../../../hooks/use-departments', () => ({ useDepartments: jest.fn() }));

const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };

const DEPT = 'dept-fin';

function classe(id: string, codigo: string, nome: string, departamentoIds: string[] = []): ClasseDto {
  return {
    id,
    codigo,
    nome,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds,
    folha: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function dossie(id: string, nome: string): DossieDto {
  return {
    id,
    nome,
    descricao: null,
    status: 'ABERTO',
    dataAbertura: '2026-01-01',
    dataEncerramento: null,
    departamentoId: DEPT,
    arquivoId: null,
    nivelAcesso: 'RESTRITO',
    interessadoNome: null,
    interessadoDocumento: null,
    classeId: null,
    temporalidadeId: null,
    documentsCount: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  } satisfies DossieDto;
}

// Só os campos que a fila usa (o hook está mockado).
type DocumentoNaFila = Pick<
  DocumentDto,
  'id' | 'nome' | 'departamentoId' | 'numeroProtocolo' | 'classeId' | 'classe' | 'dossieId'
>;

function documento(id: string, nome: string, departamentoId: string | null = DEPT): DocumentoNaFila {
  return {
    id,
    nome,
    departamentoId,
    numeroProtocolo: '2026/000001',
    classeId: null,
    classe: null,
    dossieId: null,
  };
}

const mutate = jest.fn();

function setup({
  role = 'VIEWER',
  permissoes = ['DOCUMENTS_CLASSIFY'],
  dossies = [dossie('dossie-1', 'Processo 123')],
  documentos = [documento('doc-1', 'Contrato avulso')],
}: {
  role?: string;
  permissoes?: string[];
  dossies?: DossieDto[];
  documentos?: DocumentoNaFila[];
} = {}) {
  useSession.mockReturnValue({
    data: {
      user: {
        role,
        permissoes,
        accessToken: 't',
        modoUso: 'GED',
        selectedDepartmentId: DEPT,
        departamentos: [{ id: DEPT, nome: 'Financeiro' }],
      },
    },
    status: 'authenticated',
  });
  (useFilaDossies as jest.Mock).mockReturnValue({
    data: { data: dossies, total: dossies.length, page: 1, limit: 20 },
    isLoading: false,
  });
  (useFilaDocumentos as jest.Mock).mockReturnValue({
    data: { data: documentos, total: documentos.length, page: 1, limit: 20 },
    isLoading: false,
  });
  (useClassificarEmLote as jest.Mock).mockReturnValue({ mutate, isPending: false });
  (useClasses as jest.Mock).mockReturnValue({
    data: [classe('contratos', '01.1', 'Contratos', [DEPT]), classe('rh', '01.2', 'Admissões', ['dept-rh'])],
  });
  (useDepartments as jest.Mock).mockReturnValue({ data: [{ id: DEPT, nome: 'Financeiro' }] });
}

function escolherClasse(nome: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
  fireEvent.click(screen.getByRole('option', { name: nome }));
}

beforeEach(() => jest.clearAllMocks());

describe('FilaClassificarDocumentos', () => {
  it('lista os Dossiês e os Documentos avulsos sem Classe', () => {
    setup();
    render(<FilaClassificarDocumentos />);

    const dossies = screen.getByRole('region', { name: 'Dossiês sem Classe' });
    const documentos = screen.getByRole('region', { name: 'Documentos avulsos sem Classe' });
    expect(within(dossies).getByText('Processo 123')).toBeInTheDocument();
    expect(within(documentos).getByText('Contrato avulso')).toBeInTheDocument();
    expect(within(documentos).getByText('2026/000001')).toBeInTheDocument();
  });

  it('classifica em lote os itens selecionados com a Classe escolhida', () => {
    setup();
    render(<FilaClassificarDocumentos />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Processo 123' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Contrato avulso' }));
    escolherClasse('01.1 — Contratos');
    expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 2 selecionados' }));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toEqual({
      classeId: 'contratos',
      dossieIds: ['dossie-1'],
      documentIds: ['doc-1'],
    });
  });

  it('classifica o Documento sem departamento no Departamento ativo, e avisa antes', () => {
    setup({ documentos: [documento('doc-1', 'Contrato avulso'), documento('doc-2', 'Sem dono', null)] });
    render(<FilaClassificarDocumentos />);

    expect(screen.getByRole('row', { name: /Sem dono/ })).toHaveTextContent('Sem departamento');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Contrato avulso' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Sem dono' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 documento sem departamento vai para Financeiro, o Departamento ativo.',
    );
    escolherClasse('01.1 — Contratos');
    fireEvent.click(screen.getByRole('button', { name: 'Classificar 2 selecionados' }));

    expect(mutate.mock.calls[0][0]).toEqual({
      classeId: 'contratos',
      dossieIds: [],
      documentIds: ['doc-1', 'doc-2'],
      departamentoId: DEPT,
    });
  });

  it('seleciona todos os itens de uma lista de uma vez', () => {
    setup({ dossies: [dossie('dossie-1', 'Processo 123'), dossie('dossie-2', 'Processo 456')] });
    render(<FilaClassificarDocumentos />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todos os Dossiês' }));

    expect(screen.getByRole('button', { name: 'Classificar 2 selecionados' })).toBeInTheDocument();
  });

  it('só permite classificar com itens selecionados e Classe escolhida', () => {
    setup();
    render(<FilaClassificarDocumentos />);

    expect(screen.getByRole('button', { name: /Classificar/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Processo 123' }));
    expect(screen.getByRole('button', { name: 'Classificar 1 selecionado' })).toBeDisabled();
    escolherClasse('01.1 — Contratos');
    expect(screen.getByRole('button', { name: 'Classificar 1 selecionado' })).toBeEnabled();
  });

  it('pede só os itens do Departamento ativo, também para administradores', () => {
    setup({ role: 'ADMIN' });
    render(<FilaClassificarDocumentos />);

    for (const fila of [useFilaDossies, useFilaDocumentos]) {
      expect(fila).toHaveBeenLastCalledWith(expect.objectContaining({ departamentoId: DEPT }));
    }
    expect(screen.queryByRole('button', { name: 'Departamento' })).not.toBeInTheDocument();
  });

  it('mostra a fila vazia', () => {
    setup({ dossies: [], documentos: [] });
    render(<FilaClassificarDocumentos />);

    expect(screen.getByText('Nenhum Dossiê sem Classe.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum Documento avulso sem Classe.')).toBeInTheDocument();
  });

  it('sem a permissão "classificar", não mostra a fila', () => {
    setup({ permissoes: [] });
    render(<FilaClassificarDocumentos />);

    expect(screen.getByText('Você não tem permissão para classificar documentos.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Dossiês sem Classe' })).not.toBeInTheDocument();
  });
});
