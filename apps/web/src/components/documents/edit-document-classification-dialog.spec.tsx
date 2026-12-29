import type { ReactElement } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ClasseDto, DocumentDto } from '@/types';
import { EditDocumentClassificationDialog } from './edit-document-classification-dialog';
import { useUpdateDocument } from '../../hooks/use-documents';
import { useClasses } from '../../hooks/use-classes';
import { useDossie, useDossies } from '../../hooks/use-dossies';
import { comPerfil, perfilCom } from '../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('../../hooks/use-documents', () => ({ useUpdateDocument: jest.fn() }));
jest.mock('../../hooks/use-classes', () => ({ useClasses: jest.fn() }));
jest.mock('../../hooks/use-dossies', () => ({
  useDossies: jest.fn(),
  useDossie: jest.fn(),
}));
jest.mock('../../hooks/use-departments', () => ({
  useAllDepartments: jest.fn().mockReturnValue({
    data: [
      { id: 'dept-fin', nome: 'Financeiro' },
      { id: 'dept-rh', nome: 'RH' },
    ],
  }),
}));

const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };

const RH = { id: 'dept-rh', nome: 'RH' };
const renderizar = (janela: ReactElement) => render(janela, comPerfil(perfilCom([RH])));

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

function documento(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    vencido: false,
    nivelAcesso: 'RESTRITO',
    departamentoId: 'dept-fin',
    classeId: null,
    classe: null,
    temporalidadeId: null,
    temporalidadeVersao: null,
    dossieId: null,
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: '2026-01-01',
    origem: 'NATO_DIGITAL',
    tipoDocumentalId: null,
    tipoDocumental: null,
    interessadoNome: null,
    interessadoDocumento: null,
    fase: 'CORRENTE',
    faseDesde: '2026-01-01',
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 10,
    isActive: true,
    vencimentoCorrente: null,
    vencimentoIntermediario: null,
    aptoTransferencia: false,
    aguardandoDestinacao: false,
    destaque: false,
    exigeCadastro: false,
    departamentosAdicionais: [],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    acoes: ['EDITAR_DOCUMENTOS', 'MUDAR_DEPARTAMENTO', 'CLASSIFICAR'],
    ...overrides,
  };
}

const mutate = jest.fn();

const PROCESSO = { id: 'dossie-1', nome: 'Processo 123' };
// Fora dos 100 primeiros: só a busca no servidor chega a ele.
const DISTANTE = { id: 'dossie-150', nome: 'Processo 150' };

beforeEach(() => {
  jest.clearAllMocks();
  (useUpdateDocument as jest.Mock).mockReturnValue({ mutate, isPending: false });
  (useDossies as jest.Mock).mockImplementation(({ search }: { search?: string }) => ({
    data: { data: search === '150' ? [DISTANTE] : [PROCESSO] },
  }));
  (useDossie as jest.Mock).mockImplementation((id?: string) => ({
    data: [PROCESSO, DISTANTE].find((dossie) => dossie.id === id),
  }));
  (useClasses as jest.Mock).mockReturnValue({
    data: [
      classe('contratos', '01.1', 'Contratos', ['dept-fin']),
      classe('admissoes', '01.2', 'Admissões', ['dept-rh']),
    ],
  });
  useSession.mockReturnValue({
    data: { user: { role: 'ADMIN', accessToken: 't', departamentoAtivo: RH } },
    status: 'authenticated',
  });
});

describe('EditDocumentClassificationDialog', () => {
  it('classifica o documento avulso numa Classe folha do seu departamento', async () => {
    renderizar(<EditDocumentClassificationDialog document={documento()} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { classeId: 'contratos' } });
  });

  it('documento sem departamento: vai para o Departamento ativo junto com a Classe', async () => {
    renderizar(
      <EditDocumentClassificationDialog document={documento({ departamentoId: null })} onClose={jest.fn()} />,
    );

    expect(screen.getByText('RH')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    fireEvent.click(screen.getByRole('option', { name: '01.2 — Admissões' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({
      id: 'doc-1',
      payload: { departamentoId: 'dept-rh', classeId: 'admissoes' },
    });
  });

  it('ao mover para um Dossiê, o documento passa a usar a Classe do Dossiê (sem classeId)', async () => {
    renderizar(<EditDocumentClassificationDialog document={documento()} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Dossiê' }));
    fireEvent.click(screen.getByRole('option', { name: 'Processo 123' }));
    expect(screen.getByText('O documento usa a Classe do Dossiê.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { dossieId: 'dossie-1' } });
  });

  it('should find on the server a Dossiê beyond the first ones, in the departamento of the document', async () => {
    renderizar(<EditDocumentClassificationDialog document={documento()} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Dossiê' }));
    expect(screen.queryByRole('option', { name: 'Processo 150' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Buscar…'), { target: { value: '150' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Processo 150' }));

    expect(useDossies).toHaveBeenLastCalledWith(expect.objectContaining({ departamentoId: 'dept-fin' }), expect.anything());
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { dossieId: 'dossie-150' } });
  });

  it('should show the current Dossiê when it is not among the first ones', () => {
    renderizar(<EditDocumentClassificationDialog document={documento({ dossieId: 'dossie-150' })} onClose={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Dossiê' })).toHaveTextContent('Processo 150');
  });

  describe('Departamento', () => {
    const FIN = { id: 'dept-fin', nome: 'Financeiro' };
    const abrir = (doc: DocumentDto, departamentos: Parameters<typeof perfilCom>[0]) =>
      render(<EditDocumentClassificationDialog document={doc} onClose={jest.fn()} />, comPerfil(perfilCom(departamentos)));
    const escolher = (campo: string, opcao: string) => {
      fireEvent.click(screen.getByRole('button', { name: campo }));
      fireEvent.click(screen.getByRole('option', { name: opcao }));
    };
    const salvar = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
      return mutate.mock.calls[0][0].payload;
    };

    it('should offer only where the person can protocolar, besides the current one', () => {
      abrir(documento(), [
        { ...FIN, permissoes: ['VISUALIZAR', 'EDITAR_DOCUMENTOS'] },
        RH,
        { id: 'dept-jur', nome: 'Jurídico', permissoes: ['VISUALIZAR', 'EDITAR_DOCUMENTOS'] },
      ]);

      fireEvent.click(screen.getByRole('button', { name: 'Departamento' }));
      expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Financeiro', 'RH']);
    });

    it('should show it as text when there is nowhere else to go', () => {
      abrir(documento(), [FIN]);

      expect(screen.getByText('Financeiro')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Departamento' })).not.toBeInTheDocument();
    });

    it('should move the document, leaving its Dossiê and the Classe that came from it', async () => {
      abrir(documento({ dossieId: 'dossie-1', classeId: 'contratos' }), [FIN, RH]);

      escolher('Departamento', 'RH');
      expect(screen.getByText(/^O documento sai de Financeiro/)).toBeInTheDocument();
      escolher('Classe', '01.2 — Admissões');

      expect(await salvar()).toEqual({ departamentoId: 'dept-rh', dossieId: null, classeId: 'admissoes' });
    });

    it('should bring the Dossiê back when the departamento goes back', async () => {
      abrir(documento({ dossieId: 'dossie-1' }), [FIN, RH]);

      escolher('Departamento', 'RH');
      escolher('Departamento', 'Financeiro');

      expect(screen.getByRole('button', { name: 'Dossiê' })).toHaveTextContent('Processo 123');
    });

    it('should warn who will stop seeing it', () => {
      abrir(documento(), [FIN, { ...RH, permissoes: ['PROTOCOLAR'] }]);

      escolher('Departamento', 'RH');

      expect(screen.getByText(/este deixa de aparecer para você/)).toBeInTheDocument();
    });

    it('should ask for the first one when the person cannot protocolar in the active departamento', async () => {
      abrir(documento({ departamentoId: null }), [FIN, { ...RH, permissoes: ['EDITAR_DOCUMENTOS'] }]);

      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      expect(await screen.findByText('Selecione o departamento', { selector: 'p' })).toBeInTheDocument();
      expect(mutate).not.toHaveBeenCalled();
      escolher('Departamento', 'Financeiro');

      expect(await salvar()).toEqual({ departamentoId: 'dept-fin' });
    });
  });

  it('quem edita e não classifica este documento tem a Classe travada, mesmo classificando no Departamento ativo', () => {
    renderizar(
      <EditDocumentClassificationDialog document={documento({ acoes: ['EDITAR_DOCUMENTOS'] })} onClose={jest.fn()} />,
    );

    expect(screen.getByRole('button', { name: 'Classe' })).toBeDisabled();
    expect(screen.getByText('Só quem pode classificar este documento muda a Classe.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dossiê' })).toBeEnabled();
    expect(screen.queryByText(/a troca só é aceita/)).not.toBeInTheDocument();
  });

  it('should let who edits from a departamento adicional change the Classe, but not the departamento', async () => {
    const doc = documento({ acoes: ['EDITAR_DOCUMENTOS', 'CLASSIFICAR'], departamentoNome: 'Financeiro' });
    renderizar(<EditDocumentClassificationDialog document={doc} onClose={jest.fn()} />);

    expect(screen.getByText('Financeiro')).toBeInTheDocument();
    expect(screen.getByText('Só muda para quem pode editar os documentos do departamento dele.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Departamento' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { classeId: 'contratos' } });
  });

  it('should keep the Documento in a Dossiê the person does not see, and say why', () => {
    (useDossie as jest.Mock).mockReturnValue({ isError: true });
    renderizar(<EditDocumentClassificationDialog document={documento({ dossieId: 'dossie-9' })} onClose={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Dossiê' })).toHaveTextContent('Dossiê a que você não tem acesso');
    expect(screen.getByRole('button', { name: 'Dossiê' })).toBeDisabled();
    expect(screen.getByText('Só quem vê este dossiê pode tirar o documento dele.')).toBeInTheDocument();
  });

  it('should not suggest a departamento, nor ask for one, to who cannot give it', () => {
    const onClose = jest.fn();
    const doc = documento({ acoes: ['EDITAR_DOCUMENTOS'], departamentoId: null });
    renderizar(<EditDocumentClassificationDialog document={doc} onClose={onClose} />);

    expect(screen.queryByText('RH')).not.toBeInTheDocument();
    expect(screen.queryByText(/ele vai para o departamento escolhido/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    return waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mutate).not.toHaveBeenCalled();
    });
  });

  it('com Classe, avisa antes que trocar o Dossiê sem classificar só vale se a Classe continuar a mesma', () => {
    const doc = documento({
      acoes: ['EDITAR_DOCUMENTOS'], classeId: 'contratos', classe: { id: 'contratos', codigo: '01.1', nome: 'Contratos' },
    });
    renderizar(<EditDocumentClassificationDialog document={doc} onClose={jest.fn()} />);

    expect(screen.getByText(/a troca só é aceita se a Classe dele continuar a mesma/)).toBeInTheDocument();
  });

  it('quem só classifica muda a Classe, e nem o departamento nem o Dossiê', async () => {
    renderizar(<EditDocumentClassificationDialog document={documento({ acoes: ['CLASSIFICAR'] })} onClose={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'Departamento' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dossiê' })).toBeDisabled();
    expect(screen.getByText('Só muda para quem pode editar este documento.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Classe' }));
    fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'doc-1', payload: { classeId: 'contratos' } });
  });

  it('no RED, a quem só classifica, a janela se chama "Definir categoria"', () => {
    useSession.mockReturnValue({
      data: { user: { role: 'ADMIN', accessToken: 't', modoUso: 'RED', departamentoAtivo: RH } },
      status: 'authenticated',
    });
    renderizar(<EditDocumentClassificationDialog document={documento({ acoes: ['CLASSIFICAR'] })} onClose={jest.fn()} />);

    expect(screen.getByRole('dialog', { name: 'Definir categoria' })).toBeInTheDocument();
  });

  it.each(['INTERMEDIARIA', 'PERMANENTE'] as const)(
    'no GED, na Fase %s, avisa antes o que a API recusa, sem travar o que ainda vale',
    (fase) => {
      renderizar(<EditDocumentClassificationDialog document={documento({ fase })} onClose={jest.fn()} />);

      expect(screen.getByText(/fora da Fase Corrente.*mantenha a Temporalidade/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Classe' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Dossiê' })).toBeEnabled();
    },
  );

  it.each([
    ['na Fase Corrente', 'CORRENTE', 'GED'],
    ['no RED, que não tem Fase', 'INTERMEDIARIA', 'RED'],
  ] as const)('%s, não avisa nada', (_caso, fase, modoUso) => {
    useSession.mockReturnValue({
      data: { user: { role: 'ADMIN', accessToken: 't', modoUso, departamentoAtivo: RH } },
      status: 'authenticated',
    });
    renderizar(<EditDocumentClassificationDialog document={documento({ fase })} onClose={jest.fn()} />);

    expect(screen.queryByText(/Fase Corrente/)).not.toBeInTheDocument();
  });
});
