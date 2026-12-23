import { fireEvent, render, screen, within } from '@testing-library/react';
import { ModoUsoSection } from './modo-uso-section';

const mockUseModoUso = jest.fn();
const mockHasPermission = jest.fn();
const mockMutate = jest.fn();

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => mockUseModoUso(),
  useTrocarModoUso: () => ({ mutate: mockMutate, isPending: false }),
}));

jest.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ hasPermission: mockHasPermission }),
}));

function emModo(modoUso: 'RED' | 'GED'): void {
  mockUseModoUso.mockReturnValue({ modoUso, isRed: modoUso === 'RED', isGed: modoUso === 'GED' });
}

const cartao = (nome: string) => screen.getByRole('listitem', { name: nome });
const RED = 'RED: Repositório Eletrônico de Documentos';
const GED = 'GED: Gerenciador Eletrônico de Documentos';
const oQueMuda = () => screen.queryByRole('region', { name: 'O que muda ao trocar para GED' });

describe('ModoUsoSection', () => {
  beforeEach(() => {
    mockUseModoUso.mockReset();
    mockHasPermission.mockReset().mockReturnValue(true);
    mockMutate.mockReset();
  });

  it.each([
    ['RED', RED, GED],
    ['GED', GED, RED],
  ] as const)('compara os dois modos e marca o atual: %s', (modo, atual, outro) => {
    emModo(modo);

    render(<ModoUsoSection />);

    expect(within(cartao(atual)).getByText('Modo atual')).toBeInTheDocument();
    expect(within(cartao(outro)).queryByText('Modo atual')).not.toBeInTheDocument();
  });

  it('no RED mostra o que muda antes da troca, e só troca depois de confirmar', () => {
    emModo('RED');

    render(<ModoUsoSection />);

    const aviso = oQueMuda();
    expect(aviso).toHaveTextContent('Gestão documental');
    expect(aviso).toHaveTextContent('Tabela de Temporalidade');
    expect(aviso).toHaveTextContent('Classe');
    expect(aviso).toHaveTextContent('Classificar documentos');
    // Classificado no RED, sem Temporalidade: não entra na fila e também não conta prazo.
    expect(aviso).toHaveTextContent('só conta prazo o documento que tiver uma Temporalidade');

    fireEvent.click(screen.getByRole('button', { name: 'Trocar para GED' }));

    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toHaveTextContent('Classificar documentos');
    expect(dialogo).toHaveTextContent('não pode ser feita por esta tela');
    expect(mockMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar troca para GED' }));

    expect(mockMutate).toHaveBeenCalledWith('GED', expect.anything());
  });

  it('cancelar o aviso não troca o modo', () => {
    emModo('RED');

    render(<ModoUsoSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Trocar para GED' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('no RED sem a permissão de trocar modo não oferece a troca', () => {
    emModo('RED');
    mockHasPermission.mockReturnValue(false);

    render(<ModoUsoSection />);

    expect(mockHasPermission).toHaveBeenCalledWith('MODO_USO_CHANGE');
    expect(screen.queryByRole('button', { name: 'Trocar para GED' })).not.toBeInTheDocument();
  });

  it('no GED explica por que não se volta ao RED, sem oferecer a troca nem um contato', () => {
    emModo('GED');

    render(<ModoUsoSection />);

    expect(
      screen.getByText(/A troca de GED para RED não pode ser feita por esta tela.*prazos de guarda em andamento/),
    ).toBeInTheDocument();
    expect(oQueMuda()).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/suporte/i);
  });
});
