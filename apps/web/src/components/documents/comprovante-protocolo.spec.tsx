import { fireEvent, render, screen } from '@testing-library/react';
import { ComprovanteProtocolo, type DocumentoDoComprovante } from './comprovante-protocolo';

jest.mock('../../hooks/use-active-department', () => ({
  useDepartmentName: () => (id: string | null) => (id === 'dept-1' ? 'Financeiro' : null),
}));

const DOCUMENTO: DocumentoDoComprovante = {
  id: 'doc-1',
  nome: 'Contrato da limpeza',
  numeroProtocolo: '2026/000413',
  // 31/12 à noite em São Paulo: em UTC já é o dia seguinte.
  createdAt: '2027-01-01T01:05:00.000Z',
  departamentoId: 'dept-1',
  tipoDocumental: { id: 't', nome: 'Contrato' },
  hashSha256: 'ab'.repeat(32),
  jaRegistrado: false,
};

describe('ComprovanteProtocolo', () => {
  it('mostra o que o servidor registrou, com a hora de São Paulo', () => {
    render(<ComprovanteProtocolo documento={DOCUMENTO} onNovo={jest.fn()} />);

    expect(screen.getByRole('heading', { name: 'Documento protocolado' })).toHaveFocus();
    expect(screen.getByText('2026/000413')).toBeInTheDocument();
    expect(screen.getByText('31/12/2026, às 22:05 (horário de Brasília)')).toBeInTheDocument();
    for (const texto of ['Contrato da limpeza', 'Contrato', 'Financeiro', DOCUMENTO.hashSha256 ?? '']) {
      expect(screen.getByText(texto)).toBeInTheDocument();
    }
    expect(screen.queryByText(/tentativa anterior/)).not.toBeInTheDocument();
  });

  it('não se apresenta como certificado', () => {
    render(<ComprovanteProtocolo documento={DOCUMENTO} onNovo={jest.fn()} />);

    expect(screen.getByText(/Não é certificado digital, assinatura eletrônica nem carimbo do tempo/)).toBeInTheDocument();
  });

  it('leva ao Detalhe e a um novo protocolo', () => {
    const onNovo = jest.fn();
    render(<ComprovanteProtocolo documento={DOCUMENTO} onNovo={onNovo} />);

    expect(screen.getByRole('link', { name: 'Ver documento' })).toHaveAttribute('href', '/documents/doc-1');
    fireEvent.click(screen.getByRole('button', { name: 'Protocolar outro documento' }));
    expect(onNovo).toHaveBeenCalledTimes(1);
  });

  it('diz quando o documento já tinha sido registrado na tentativa anterior', () => {
    render(<ComprovanteProtocolo documento={{ ...DOCUMENTO, jaRegistrado: true }} onNovo={jest.fn()} />);

    expect(screen.getByText(/já tinha sido registrado na tentativa anterior/)).toBeInTheDocument();
  });
});
