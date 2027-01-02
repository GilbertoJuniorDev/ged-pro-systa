import { render, screen, within } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import type { DocumentDto } from '@/types';
import { CicloDeVida } from './ciclo-de-vida';
import { comPerfil, perfilCom } from '../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

function documento(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    nome: 'Contrato',
    descricao: null,
    validade: null,
    vencido: false,
    acoes: [],
    nivelAcesso: 'RESTRITO', fundamento: null, fundamentoTexto: null,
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
    departamentosAdicionais: [],
    acessoUsuarioIds: [],
    exclusaoPendente: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const CLASSE = { id: 'c-1', codigo: '010.1', nome: 'Contratos' };
const DOSSIE = { id: 'd-1', nome: 'Fornecedores' };

const CORRENTE: Partial<DocumentDto> = {
  classeId: CLASSE.id,
  classe: CLASSE,
  temporalidadeId: 't-1',
  temporalidadeVersao: 1,
  destinacao: 'ELIMINACAO',
  fase: 'CORRENTE',
  faseDesde: '2026-01-01',
  vencimentoCorrente: '2031-01-01',
  vencimentoIntermediario: null,
  aptoTransferencia: false,
  aguardandoDestinacao: false,
};
const SEM_PRAZO = { temporalidadeId: null, temporalidadeVersao: null, destinacao: null, vencimentoCorrente: null };

const FIN = { id: 'dept-fin', nome: 'Financeiro' };

function abrir(
  campos: Partial<DocumentDto>,
  { modoUso = 'GED', permissoes = [] }: { modoUso?: 'RED' | 'GED'; permissoes?: readonly PermissaoDoDepartamento[] } = {},
) {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'u1', accessToken: 't', modoUso, departamentoAtivo: FIN } },
    status: 'authenticated',
  });
  render(
    <CicloDeVida document={documento(campos)} dossie={campos.dossieId ? DOSSIE : undefined} onAct={jest.fn()} />,
    comPerfil(perfilCom([{ ...FIN, permissoes }])),
  );
}

const etapas = () => within(screen.getByRole('region', { name: 'Ciclo de vida' })).getAllByRole('listitem');
const textos = () => etapas().map((etapa) => etapa.textContent);

describe('Ciclo de vida do Documento', () => {
  it('should show the current Fase, since when, and the next date in Fase Corrente, on the days recorded', () => {
    abrir(CORRENTE);

    const [corrente, intermediaria, destinacao] = etapas();
    expect(corrente).toHaveAttribute('aria-current', 'step');
    expect(corrente).toHaveTextContent('Corrente');
    expect(corrente).toHaveTextContent('Desde 01/01/2026');
    expect(intermediaria).toHaveTextContent('Transferência prevista para 01/01/2031');
    expect(destinacao).toHaveTextContent('Eliminação');
    expect(destinacao).toHaveTextContent('A data será conhecida depois da transferência');
  });

  it('should say that it can be transferred when the API says so', () => {
    abrir({ ...CORRENTE, vencimentoCorrente: '2026-03-01', aptoTransferencia: true });

    expect(screen.getByText('Apto para transferência')).toBeInTheDocument();
    expect(etapas()[1]).toHaveTextContent('Prazo da Fase Corrente cumprido em 01/03/2026');
  });

  it('should keep the Corrente deadline and show the date of the Destinação in Fase Intermediária', () => {
    abrir({
      ...CORRENTE, fase: 'INTERMEDIARIA', faseDesde: '2026-03-10', vencimentoCorrente: '2026-03-01',
      vencimentoIntermediario: '2027-03-10', destinacao: 'GUARDA_PERMANENTE',
    });

    const [corrente, intermediaria, destinacao] = etapas();
    expect(corrente).toHaveTextContent('Prazo da Fase: 01/03/2026');
    expect(intermediaria).toHaveAttribute('aria-current', 'step');
    expect(intermediaria).toHaveTextContent('Desde 10/03/2026');
    expect(destinacao).toHaveTextContent('Guarda permanente');
    expect(destinacao).toHaveTextContent('Prevista para 10/03/2027');
  });

  it('should say that it waits for the Destinação when the API says so', () => {
    abrir({
      ...CORRENTE, fase: 'INTERMEDIARIA', faseDesde: '2020-03-10', vencimentoIntermediario: '2021-03-10', aguardandoDestinacao: true,
    });

    expect(screen.getByText('Aguardando destinação')).toBeInTheDocument();
    expect(etapas()[2]).toHaveTextContent('Prazo da Fase Intermediária cumprido em 10/03/2021');
  });

  it('should have no next date in Fase Permanente', () => {
    abrir({ ...CORRENTE, fase: 'PERMANENTE', faseDesde: '2026-05-01', destinacao: 'GUARDA_PERMANENTE' });

    expect(etapas()[2]).toHaveAttribute('aria-current', 'step');
    expect(etapas()[2]).toHaveTextContent('Desde 01/05/2026');
    expect(textos().join(' ')).not.toMatch(/[Pp]revista|será conhecida/);
  });

  it.each([
    ['avulso sem Classe', { ...SEM_PRAZO, classe: null, classeId: null }, /Este documento não tem Classe/],
    ['Dossiê sem Classe', { ...SEM_PRAZO, classe: null, classeId: null, dossieId: 'd-1' }, /O Dossiê deste documento não tem Classe/],
    ['Classe sem Temporalidade aplicada', SEM_PRAZO, /Nenhuma Temporalidade foi aplicada a este documento/],
    ['Dossiê ou Arquivo aberto', { dossieId: 'd-1', vencimentoCorrente: null }, /quando o Dossiê, ou o Arquivo em que ele está, for encerrado/],
    ['avulso que espera um Dossiê', { vencimentoCorrente: null }, /encerramento do Dossiê, e este documento não está em nenhum/],
  ])('should tell why there is no date: %s', (_caso, campos, motivo) => {
    abrir({ ...CORRENTE, ...campos });

    expect(screen.getByText(motivo)).toBeInTheDocument();
    expect(etapas()[1]).toHaveTextContent('Sem data prevista');
    expect(textos().join(' ')).not.toMatch(/prevista para|cumprido/i);
  });

  it('should tell why there is no date for a document transferred before its Dossiê was closed', () => {
    abrir({ ...CORRENTE, fase: 'INTERMEDIARIA', dossieId: 'd-1', vencimentoCorrente: null });

    expect(screen.getByText(/quando o Dossiê, ou o Arquivo em que ele está, for encerrado/)).toBeInTheDocument();
    expect(etapas()[2]).toHaveTextContent('Sem data prevista');
  });

  const SEM_CLASSE = { ...CORRENTE, ...SEM_PRAZO, classe: null, classeId: null, departamentoId: 'dept-rh' };

  it.each<[string, Partial<DocumentDto>]>([
    ['Transferir', { ...CORRENTE, acoes: ['TRANSFERIR_RECOLHER'] }],
    ['Classificar', { ...SEM_CLASSE, acoes: ['CLASSIFICAR'] }],
    ['Classificar dossiê', { ...SEM_CLASSE, dossieId: 'd-1', acoes: ['CLASSIFICAR'] }],
  ])('should offer "%s" when the API allows it, whatever the perfil in the active departamento', (acao, campos) => {
    abrir(campos);
    expect(screen.getAllByRole('button').map((botao) => botao.textContent)).toEqual([acao]);
  });

  it.each<[string, PermissaoDoDepartamento[], DocumentDto['acoes'], boolean]>([
    ['can give it one and registers in the active one', ['PROTOCOLAR'], ['CLASSIFICAR', 'MUDAR_DEPARTAMENTO'], true],
    ['cannot give it one', ['PROTOCOLAR'], ['CLASSIFICAR'], false],
    ['cannot register in the active one', [], ['CLASSIFICAR', 'MUDAR_DEPARTAMENTO'], false],
  ])('should classify a document without departamento only when the person %s', (_caso, permissoes, acoes, oferece) => {
    abrir({ ...SEM_CLASSE, departamentoId: null, acoes }, { permissoes });
    expect(screen.queryAllByRole('button')).toHaveLength(oferece ? 1 : 0);
  });

  it.each([
    ['não pode nada nele', CORRENTE, []],
    ['só pode editar e classificar', CORRENTE, ['EDITAR_DOCUMENTOS', 'CLASSIFICAR']],
    ['sem Classe, só pode transferir', SEM_CLASSE, ['TRANSFERIR_RECOLHER']],
    ['sem Temporalidade', { ...CORRENTE, ...SEM_PRAZO }, ['TRANSFERIR_RECOLHER', 'CLASSIFICAR']],
    ['fora da Fase Corrente', { ...CORRENTE, fase: 'INTERMEDIARIA' }, ['TRANSFERIR_RECOLHER', 'CLASSIFICAR']],
  ] as const)('should offer no action: %s', (_caso, campos, acoes) => {
    abrir({ ...campos, acoes }, { permissoes: ['TRANSFERIR_RECOLHER', 'CLASSIFICAR', 'PROTOCOLAR'] });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('should not exist in RED', () => {
    abrir(CORRENTE, { modoUso: 'RED' });
    expect(screen.queryByText('Ciclo de vida')).not.toBeInTheDocument();
  });
});
