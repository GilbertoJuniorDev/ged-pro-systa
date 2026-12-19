import { render, screen } from '@testing-library/react';
import type { DocumentDto } from '@/types';
import { CicloDeVidaBadges, CicloDeVidaCampos } from './ciclo-de-vida';

let mockIsRed = false;

jest.mock('@/hooks/use-modo-uso', () => ({
  useModoUso: () => ({ isRed: mockIsRed, isGed: !mockIsRed }),
}));

function documento(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    vencido: false,
    nivelAcesso: 'RESTRITO',
    departamentoId: null,
    classeId: null,
    classe: null,
    dossieId: null,
    numeroProtocolo: '2026/000001',
    hashSha256: null,
    dataDocumento: '2026-01-01',
    origem: null,
    tipoDocumentalId: null,
    tipoDocumental: null,
    interessadoNome: null,
    interessadoDocumento: null,
    arquivoNome: 'contrato.pdf',
    arquivoMimeType: 'application/pdf',
    arquivoTamanho: 1024,
    isActive: true,
    destaque: false,
    exigeCadastro: false,
    acessoDepartamentoIds: [],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const EM_GED: Partial<DocumentDto> = {
  temporalidadeId: 't-1',
  temporalidadeVersao: 1,
  destinacao: 'GUARDA_PERMANENTE',
  fase: 'INTERMEDIARIA',
  faseDesde: '2026-03-10',
  vencimentoCorrente: '2026-03-01',
  vencimentoIntermediario: '2027-03-10',
  aptoTransferencia: false,
  aguardandoDestinacao: true,
};

function renderCiclo(doc: DocumentDto) {
  return render(
    <dl>
      <CicloDeVidaBadges document={doc} />
      <CicloDeVidaCampos document={doc} />
    </dl>,
  );
}

describe('Ciclo de vida do Documento', () => {
  beforeEach(() => {
    mockIsRed = false;
  });

  it('mostra a Fase, o estado derivado, a Destinação e desde quando está na Fase no modo GED', () => {
    renderCiclo(documento(EM_GED));

    expect(screen.getByText('Intermediária')).toBeInTheDocument();
    expect(screen.getByText('Aguardando destinação')).toBeInTheDocument();
    expect(screen.getByText('Guarda permanente')).toBeInTheDocument();
    expect(screen.getByText('Na fase atual desde')).toBeInTheDocument();
    expect(screen.getByText('Vencimento (intermediária)')).toBeInTheDocument();
  });

  it('mostra o selo de apto para transferência', () => {
    renderCiclo(documento({ ...EM_GED, fase: 'CORRENTE', aptoTransferencia: true, aguardandoDestinacao: false }));

    expect(screen.getByText('Apto para transferência')).toBeInTheDocument();
  });

  it('não mostra Fase, prazos nem Destinação no modo RED', () => {
    mockIsRed = true;
    renderCiclo(documento(EM_GED));

    expect(screen.queryByText('Intermediária')).not.toBeInTheDocument();
    expect(screen.queryByText('Aguardando destinação')).not.toBeInTheDocument();
    expect(screen.queryByText('Destinação')).not.toBeInTheDocument();
    expect(screen.queryByText('Na fase atual desde')).not.toBeInTheDocument();
  });

  it('mostra a Situação Ativo no modo RED', () => {
    mockIsRed = true;
    renderCiclo(documento({ situacao: 'ATIVO' }));

    expect(screen.getByText('Ativo')).toBeInTheDocument();
  });

  it('mostra a Situação Arquivado no modo RED', () => {
    mockIsRed = true;
    renderCiclo(documento({ situacao: 'ARQUIVADO' }));

    expect(screen.getByText('Arquivado')).toBeInTheDocument();
  });
});
