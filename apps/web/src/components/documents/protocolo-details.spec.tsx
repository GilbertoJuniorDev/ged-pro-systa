import { render, screen } from '@testing-library/react';
import { ProtocoloDetails } from './protocolo-details';

const HASH = 'a'.repeat(64);

function renderDetails(overrides: Partial<Parameters<typeof ProtocoloDetails>[0]['document']> = {}) {
  return render(
    <dl>
      <ProtocoloDetails
        document={{
          numeroProtocolo: '2026/000042',
          hashSha256: HASH,
          dataDocumento: '2019-05-20',
          origem: 'DIGITALIZADO',
          tipoDocumental: { id: 'tipo-1', nome: 'Ofício' },
          interessadoNome: 'Maria da Silva',
          interessadoDocumento: '52998224725',
          ...overrides,
        }}
      />
    </dl>,
  );
}

describe('ProtocoloDetails', () => {
  it('mostra número de protocolo, data do documento, Tipo documental, origem, Interessado e hash', () => {
    renderDetails();

    expect(screen.getByText('Ofício')).toBeInTheDocument();
    expect(screen.getByText('2026/000042')).toBeInTheDocument();
    expect(screen.getByText('20/05/2019')).toBeInTheDocument();
    expect(screen.getByText('Digitalizado')).toBeInTheDocument();
    expect(screen.getByText('Maria da Silva')).toBeInTheDocument();
    expect(screen.getByText('529.982.247-25')).toBeInTheDocument();
    expect(screen.getByText(HASH)).toBeInTheDocument();
  });

  it('formata CNPJ do Interessado', () => {
    renderDetails({ interessadoNome: 'Empresa Ltda', interessadoDocumento: '11222333000181' });

    expect(screen.getByText('11.222.333/0001-81')).toBeInTheDocument();
  });

  it('mostra "Não informado" em documento antigo sem Tipo documental, origem nem Interessado', () => {
    renderDetails({
      tipoDocumental: null,
      origem: null,
      interessadoNome: null,
      interessadoDocumento: null,
    });

    expect(screen.getAllByText('Não informado')).toHaveLength(3);
  });

  it('avisa quando o hash ainda não foi calculado', () => {
    renderDetails({ hashSha256: null });

    expect(screen.getByText('Ainda não calculado')).toBeInTheDocument();
  });
});
