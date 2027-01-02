import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { UploadDocumentForm } from './upload-document-form';
import { useUploadDocument } from '../../hooks/use-documents';
import { useClasses } from '../../hooks/use-classes';
import { useDossie, useDossies } from '../../hooks/use-dossies';
import { useArquivo, useArquivos } from '../../hooks/use-arquivos';
import { ApiError } from '../../lib/api-client';
import { useTiposDocumentais } from '../../hooks/use-tipos-documentais';
import { hasUnsavedChanges } from '../../hooks/use-unsaved-changes';
import { comPerfil, perfilCom } from '../../../test/perfil';

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
}));

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('../../hooks/use-documents', () => ({
  useUploadDocument: jest.fn(),
  useOpcoesDeAcesso: () => ({ data: undefined }),
}));

jest.mock('../../hooks/use-classes', () => ({
  useClasses: jest.fn(),
}));

jest.mock('../../hooks/use-dossies', () => ({
  useDossies: jest.fn(),
  useDossie: jest.fn(),
}));

jest.mock('../../hooks/use-arquivos', () => ({
  useArquivos: jest.fn(),
  useArquivo: jest.fn(),
}));

jest.mock('../../hooks/use-tipos-documentais', () => ({
  useTiposDocumentais: jest.fn(),
}));

const { useSession } = jest.requireMock('next-auth/react') as { useSession: jest.Mock };

function classe(
  id: string,
  codigo: string,
  nome: string,
  extra: { folha?: boolean; departamentoIds?: string[] } = {},
) {
  return {
    id,
    codigo,
    nome,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: extra.departamentoIds ?? [],
    folha: extra.folha ?? true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const PLANO = [
  classe('classe-mae', '01', 'Administração', { folha: false }),
  classe('classe-fin', '01.1', 'Contratos', { departamentoIds: ['dept-1'] }),
  classe('classe-rh', '01.2', 'Admissões', { departamentoIds: ['dept-rh'] }),
];

function tipoDocumental(id: string, nome: string, isActive = true) {
  return {
    id,
    nome,
    descricao: null,
    isActive,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const TIPOS_DOCUMENTAIS = [
  tipoDocumental('tipo-contrato', 'Contrato'),
  tipoDocumental('tipo-memorando', 'Memorando', false),
  tipoDocumental('tipo-oficio', 'Ofício'),
];

function arquivo(id: string, codigo: string, nome: string, departamentoId = 'dept-1') {
  return { id, codigo, nome, departamentoId };
}

function dossie(
  id: string,
  nome: string,
  extra: { arquivoId?: string | null; classeId?: string | null; nivelAcesso?: string } = {},
) {
  return { id, nome, arquivoId: 'arq-1', classeId: 'classe-fin', nivelAcesso: 'PUBLICO', ...extra };
}

const DOSSIES = [
  dossie('dossie-1', 'Processo 123'),
  dossie('dossie-2', 'Processo sem Classe', { classeId: null }),
  dossie('dossie-sigiloso', 'Sindicância', { nivelAcesso: 'SIGILOSO' }),
  dossie('dossie-solto', 'Convênio solto', { arquivoId: null }),
];

const onRegistrado = jest.fn();
const onNovo = jest.fn();
const mockMutate = jest.fn();
const mockMutateAsync = jest.fn();

// Padrão RED (Classe opcional); a obrigatoriedade da Classe no GED tem testes próprios.
function setup({ modoUso = 'RED' }: { modoUso?: 'RED' | 'GED' } = {}) {
  (useRouter as jest.Mock).mockReturnValue({ push: jest.fn() });
  (useUploadDocument as jest.Mock).mockReturnValue({
    mutate: mockMutate,
    mutateAsync: mockMutateAsync,
    isPending: false,
    progresso: 0,
  });
  (useClasses as jest.Mock).mockReturnValue({ data: PLANO });
  (useTiposDocumentais as jest.Mock).mockReturnValue({ data: TIPOS_DOCUMENTAIS });
  (useArquivos as jest.Mock).mockReturnValue({
    data: { data: [arquivo('arq-1', 'FIN-2026-001', 'Contratos'), arquivo('arq-rh', 'RH-2026-001', 'Pessoal', 'dept-rh')] },
  });
  (useArquivo as jest.Mock).mockReturnValue({ data: undefined });
  (useDossies as jest.Mock).mockImplementation(
    (query: { arquivoId?: string; semArquivo?: boolean }, { enabled }: { enabled: boolean }) => ({
      data: enabled
        ? { data: DOSSIES.filter((d) => (query.semArquivo ? d.arquivoId === null : d.arquivoId === query.arquivoId)) }
        : undefined,
    }),
  );
  (useDossie as jest.Mock).mockImplementation((id?: string) => ({ data: DOSSIES.find((d) => d.id === id) }));
  entrarNoDepartamento('dept-1', { modoUso });
}

const DEPARTAMENTOS = [
  { id: 'dept-1', nome: 'Financeiro' },
  { id: 'dept-rh', nome: 'Recursos Humanos' },
];

function entrarNoDepartamento(
  departamentoId: string,
  { modoUso = 'RED' }: { modoUso?: string } = {},
) {
  useSession.mockReturnValue({
    data: {
      user: {
        accessToken: 'test-token',
        departamentoAtivo: DEPARTAMENTOS.find(({ id }) => id === departamentoId),
        modoUso,
      },
    },
    status: 'authenticated',
  });
}

function renderForm() {
  return render(<UploadDocumentForm onRegistrado={onRegistrado} onNovo={onNovo} />, comPerfil(perfilCom(DEPARTAMENTOS)));
}

function attachFile(container: HTMLElement, nome = 'contrato.pdf', lastModified = 1) {
  const fileInput = container.querySelector('input[type="file"]');
  if (!fileInput) throw new Error('file input not found');
  const file = new File(['conteudo'], nome, { type: 'application/pdf', lastModified });
  fireEvent.change(fileInput, { target: { files: [file] } });
  return file;
}

function removerDocumento() {
  fireEvent.click(screen.getByRole('button', { name: 'Remover documento' }));
}

function escolher(campo: string | RegExp, opcao: string) {
  fireEvent.click(screen.getByLabelText(campo));
  fireEvent.click(screen.getByRole('option', { name: opcao }));
}

function marcarAvulso() {
  fireEvent.click(screen.getByLabelText('Documento avulso, sem Dossiê'));
}

// Campos obrigatórios do Protocolar além do arquivo e de onde guardar: nasce Restrito, com Fundamento.
function preencherObrigatorios(origem: 'Nato-digital' | 'Digitalizado' = 'Nato-digital') {
  escolher(/^Tipo documental/, 'Ofício');
  escolher(/^Origem/, origem);
  escolher(/^Fundamento/, 'Contém dados pessoais');
}

function protocolar() {
  fireEvent.click(screen.getByRole('button', { name: 'Protocolar documento' }));
}

async function payloadEnviado(vez = 1): Promise<Record<string, unknown>> {
  await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(vez));
  return (mockMutate.mock.calls as [Record<string, unknown>, unknown][])[vez - 1][0];
}

interface Callbacks {
  onSuccess: (documento: unknown) => void;
  onError: (error: unknown) => void;
  onSettled: () => void;
}

function falharEnvio(error: unknown) {
  const [, callbacks] = mockMutate.mock.calls.at(-1) as [unknown, Callbacks];
  act(() => {
    callbacks.onError(error);
    callbacks.onSettled();
  });
}

describe('UploadDocumentForm', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('organiza os campos em Identificação, Onde guardar e Acesso', () => {
    setup();
    renderForm();

    for (const secao of ['Identificação', 'Onde guardar', 'Acesso']) {
      expect(screen.getByRole('group', { name: secao })).toBeInTheDocument();
    }
  });

  it('protocola um documento avulso com o mínimo preenchido', async () => {
    setup();
    const { container } = renderForm();
    const file = attachFile(container);
    preencherObrigatorios('Nato-digital');
    marcarAvulso();
    protocolar();

    const payload = await payloadEnviado();
    expect(payload.file).toBe(file);
    expect(payload).toMatchObject({
      nome: 'contrato',
      descricao: undefined,
      validade: undefined,
      nivelAcesso: 'RESTRITO',
      fundamento: 'DADOS_PESSOAIS',
      departamentoId: 'dept-1',
      classeId: undefined,
      dossieId: undefined,
      destaque: false,
      exigeCadastro: false,
      departamentosAdicionais: [],
      accessUserIds: [],
      dataDocumento: hojeNoFusoDaInstancia(),
      origem: 'NATO_DIGITAL',
      tipoDocumentalId: 'tipo-oficio',
      interessadoNome: undefined,
      interessadoDocumento: undefined,
    });
  });

  describe('nome', () => {
    const nome = () => screen.getByLabelText(/^Nome/);

    it('vem do arquivo escolhido e acompanha a troca dele', () => {
      setup();
      const { container } = renderForm();
      attachFile(container, 'Contrato 2026.v2.pdf');
      expect(nome()).toHaveValue('Contrato 2026.v2');

      removerDocumento();
      expect(nome()).toHaveValue('');

      attachFile(container, 'aditivo.pdf');
      expect(nome()).toHaveValue('aditivo');
    });

    it('digitado antes ou ajustado depois, nunca é trocado pelo do arquivo', () => {
      setup();
      const { container } = renderForm();
      fireEvent.change(nome(), { target: { value: 'Contrato da limpeza' } });
      attachFile(container, 'scan001.pdf');
      expect(nome()).toHaveValue('Contrato da limpeza');

      fireEvent.change(nome(), { target: { value: 'Contrato da limpeza, 2ª via' } });
      removerDocumento();
      attachFile(container, 'scan002.pdf');
      expect(nome()).toHaveValue('Contrato da limpeza, 2ª via');
      removerDocumento();
      expect(nome()).toHaveValue('Contrato da limpeza, 2ª via');
    });

    it('é obrigatório', async () => {
      setup();
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      marcarAvulso();
      fireEvent.change(nome(), { target: { value: '  ' } });
      protocolar();

      expect(await screen.findByText('Informe o nome')).toBeInTheDocument();
      expect(mockMutate).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['maior que 25 MB', { size: 26_214_401, type: 'application/pdf' }, /maior que 25/],
    ['de tipo não aceito', { size: 10, type: 'application/zip' }, /Tipo de documento não permitido/],
  ])('recusa um arquivo %s sem perder o que já estava preenchido', (_caso, dados, mensagem) => {
    setup();
    const { container } = renderForm();
    attachFile(container);
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Digitada' } });
    const recusado = new File(['x'], 'outro.pdf', { type: dados.type });
    Object.defineProperty(recusado, 'size', { value: dados.size });
    fireEvent.change(container.querySelector('input[type="file"]') as Element, { target: { files: [recusado] } });

    expect(screen.getByRole('alert')).toHaveTextContent(mensagem);
    expect(screen.getByText('contrato.pdf')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nome/)).toHaveValue('contrato');
    expect(screen.getByLabelText('Descrição')).toHaveValue('Digitada');
  });

  it('exige o Tipo documental', async () => {
    setup();
    const { container } = renderForm();
    attachFile(container);
    escolher(/^Origem/, 'Nato-digital');
    marcarAvulso();

    protocolar();

    expect(await screen.findByText('Selecione o Tipo documental')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('oferece só os Tipos documentais ativos', () => {
    setup();
    renderForm();

    fireEvent.click(screen.getByLabelText(/^Tipo documental/));

    expect(screen.getByRole('option', { name: 'Contrato' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Ofício' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Memorando' })).not.toBeInTheDocument();
  });

  it('exige a origem do documento', async () => {
    setup();
    const { container } = renderForm();
    attachFile(container);
    escolher(/^Tipo documental/, 'Ofício');
    marcarAvulso();

    protocolar();

    expect(await screen.findByText('Selecione a origem')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('exige o Fundamento e, com "Outro", o texto dele', async () => {
    setup();
    const { container } = renderForm();
    attachFile(container);
    escolher(/^Tipo documental/, 'Ofício');
    escolher(/^Origem/, 'Nato-digital');
    marcarAvulso();
    protocolar();
    expect(await screen.findByText('Selecione o Fundamento', { selector: 'p' })).toBeInTheDocument();

    escolher(/^Fundamento/, 'Outro');
    protocolar();
    expect(await screen.findByText('Descreva o Fundamento')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Qual Fundamento/), { target: { value: 'Acordo com o cliente' } });
    protocolar();
    expect(await payloadEnviado()).toMatchObject({ fundamento: 'OUTRO', fundamentoTexto: 'Acordo com o cliente' });
  });

  it('envia o Interessado com o CPF/CNPJ só com dígitos', async () => {
    setup();
    const { container } = renderForm();
    attachFile(container);
    preencherObrigatorios('Digitalizado');
    marcarAvulso();
    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: 'Maria da Silva' } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), {
      target: { value: '529.982.247-25' },
    });

    protocolar();

    await waitFor(() => expect(mockMutate).toHaveBeenCalledTimes(1));
    const [payload] = mockMutate.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(payload).toMatchObject({
      origem: 'DIGITALIZADO',
      interessadoNome: 'Maria da Silva',
      interessadoDocumento: '52998224725',
    });
  });

  it.each([
    ['inválido', 'Maria', '123.456.789-00', 'CPF/CNPJ inválido'],
    ['sem o nome do Interessado', '', '529.982.247-25', 'Informe o nome do Interessado'],
  ])('recusa CPF/CNPJ %s', async (_caso, nome, documento, mensagem) => {
    setup();
    const { container } = renderForm();
    attachFile(container);
    preencherObrigatorios('Digitalizado');
    marcarAvulso();
    fireEvent.change(screen.getByLabelText('Interessado'), { target: { value: nome } });
    fireEvent.change(screen.getByLabelText('CPF/CNPJ do Interessado'), { target: { value: documento } });

    protocolar();

    expect(await screen.findByText(mensagem)).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('shows an error and does not submit when no file is attached', async () => {
    setup();
    renderForm();

    protocolar();

    expect(await screen.findByText('Selecione um documento para protocolar')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('mostra o Departamento ativo sem oferecer outro, nem o Protocolo sem departamento', () => {
    setup();
    renderForm();

    expect(screen.getByText('Financeiro')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Selecione o departamento' })).not.toBeInTheDocument();
  });

  it('conta como não salvo assim que há um arquivo ou um campo preenchido', () => {
    setup();
    const { container, unmount } = renderForm();
    expect(hasUnsavedChanges()).toBe(false);

    attachFile(container);
    expect(hasUnsavedChanges()).toBe(true);
    unmount();
    expect(hasUnsavedChanges()).toBe(false);

    renderForm();
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Contrato' } });
    expect(hasUnsavedChanges()).toBe(true);
  });

  describe('onde guardar', () => {
    it('escolhe o Arquivo e depois um Dossiê dele, com a Classe herdada', async () => {
      setup();
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      expect(screen.getByLabelText(/^Dossiê/)).toBeDisabled();

      fireEvent.click(screen.getByLabelText(/^Arquivo/));
      expect(screen.queryByRole('option', { name: /RH-2026-001/ })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('option', { name: 'FIN-2026-001 — Contratos' }));
      fireEvent.click(screen.getByLabelText(/^Dossiê/));
      expect(screen.queryByRole('option', { name: 'Convênio solto' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('option', { name: 'Processo 123' }));

      expect(screen.getByText('01.1 — Contratos')).toBeInTheDocument();
      expect(screen.getByText('Herdada do Dossiê.')).toBeInTheDocument();
      protocolar();
      expect(await payloadEnviado()).toMatchObject({ dossieId: 'dossie-1', classeId: undefined });
    });

    it('oferece só Dossiês abertos, e também os que não estão em Arquivo', async () => {
      setup();
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      escolher(/^Arquivo/, 'Dossiês sem Arquivo');
      escolher(/^Dossiê/, 'Convênio solto');

      expect(useDossies).toHaveBeenLastCalledWith(
        expect.objectContaining({ departamentoId: 'dept-1', semArquivo: true, status: 'ABERTO' }),
        { enabled: true },
      );
      protocolar();
      expect(await payloadEnviado()).toMatchObject({ dossieId: 'dossie-solto' });
    });

    it('trocar de Arquivo esquece o Dossiê do anterior', () => {
      setup();
      renderForm();
      escolher(/^Arquivo/, 'FIN-2026-001 — Contratos');
      escolher(/^Dossiê/, 'Processo 123');
      escolher(/^Arquivo/, 'Dossiês sem Arquivo');

      expect(screen.getByLabelText(/^Dossiê/)).toHaveTextContent('Selecione o Dossiê');
    });

    it('pede o Dossiê ou a marca de avulso', async () => {
      setup();
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      protocolar();

      expect(await screen.findByText('Escolha o Dossiê ou marque documento avulso')).toBeInTheDocument();
      expect(mockMutate).not.toHaveBeenCalled();
    });

    it('avulso não leva o Dossiê escolhido antes', async () => {
      setup();
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      escolher(/^Arquivo/, 'FIN-2026-001 — Contratos');
      escolher(/^Dossiê/, 'Processo 123');
      marcarAvulso();
      expect(screen.queryByLabelText(/^Dossiê/)).not.toBeInTheDocument();
      protocolar();

      expect(await payloadEnviado()).toMatchObject({ dossieId: undefined });
    });

    it('avisa quando o Dossiê é mais restrito que o documento', () => {
      setup();
      renderForm();
      escolher(/^Arquivo/, 'FIN-2026-001 — Contratos');
      escolher(/^Dossiê/, 'Sindicância');

      expect(screen.getByText(/Este Dossiê é Sigiloso/)).toBeInTheDocument();
    });

    it('no RED chama a Classe de "Categoria (opcional)" e oferece só folhas do departamento', async () => {
      setup();
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      marcarAvulso();
      fireEvent.click(screen.getByLabelText('Categoria (opcional)'));
      expect(screen.queryByRole('option', { name: '01 — Administração' })).not.toBeInTheDocument();
      expect(screen.queryByRole('option', { name: '01.2 — Admissões' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('option', { name: '01.1 — Contratos' }));
      expect(screen.queryByText(/Classe/)).not.toBeInTheDocument();
      protocolar();

      expect(await payloadEnviado()).toMatchObject({ departamentoId: 'dept-1', classeId: 'classe-fin' });
    });

    it('no GED exige a Classe do avulso', async () => {
      setup({ modoUso: 'GED' });
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      marcarAvulso();
      protocolar();

      expect(
        await screen.findByText('No modo GED, o documento avulso precisa de uma Classe'),
      ).toBeInTheDocument();
      expect(mockMutate).not.toHaveBeenCalled();
    });

    it('no GED aceita um Dossiê ainda sem Classe e diz o que acontece', async () => {
      setup({ modoUso: 'GED' });
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      escolher(/^Arquivo/, 'FIN-2026-001 — Contratos');
      escolher(/^Dossiê/, 'Processo sem Classe');

      expect(screen.getByText(/Este Dossiê ainda não tem Classe/)).toBeInTheDocument();
      protocolar();
      expect(await payloadEnviado()).toMatchObject({ dossieId: 'dossie-2', classeId: undefined });
    });
  });

  it('explica a Validade sem prometer avisos', () => {
    setup();
    renderForm();

    expect(screen.getByLabelText('Validade')).toBeInTheDocument();
    expect(screen.getByText(/aparece como vencido/)).toHaveTextContent(/não envia aviso/);
  });

  describe('Departamento ativo trocado em outra aba', () => {
    it('não envia ao outro departamento sem a pessoa confirmar', async () => {
      setup();
      const { container, rerender } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      escolher(/^Arquivo/, 'FIN-2026-001 — Contratos');
      escolher(/^Dossiê/, 'Processo 123');

      entrarNoDepartamento('dept-rh');
      rerender(<UploadDocumentForm onRegistrado={onRegistrado} onNovo={onNovo} />);
      expect(screen.getByRole('button', { name: 'Protocolar documento' })).toBeDisabled();
      expect(screen.getByText('Financeiro')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Usar Recursos Humanos' }));
      expect(screen.getByLabelText(/^Nome/)).toHaveValue('contrato');
      expect(screen.getByLabelText(/^Dossiê/)).toBeDisabled();
      marcarAvulso();
      protocolar();
      expect(await payloadEnviado()).toMatchObject({ departamentoId: 'dept-rh', dossieId: undefined });
    });

    it('volta a valer sozinho quando o departamento de antes volta', () => {
      setup();
      const { rerender } = renderForm();
      escolher(/^Arquivo/, 'FIN-2026-001 — Contratos');
      entrarNoDepartamento('dept-rh');
      rerender(<UploadDocumentForm onRegistrado={onRegistrado} onNovo={onNovo} />);
      entrarNoDepartamento('dept-1');
      rerender(<UploadDocumentForm onRegistrado={onRegistrado} onNovo={onNovo} />);

      expect(screen.getByRole('button', { name: 'Protocolar documento' })).toBeEnabled();
      expect(screen.getByLabelText(/^Arquivo/)).toHaveTextContent('FIN-2026-001 — Contratos');
    });
  });

  describe('envio', () => {
    function preencher() {
      const { container } = renderForm();
      attachFile(container);
      preencherObrigatorios();
      marcarAvulso();
      return container;
    }

    it('dois cliques seguidos fazem um envio só', async () => {
      setup();
      preencher();
      protocolar();
      protocolar();
      await payloadEnviado();
      await act(async () => {});

      expect(mockMutate).toHaveBeenCalledTimes(1);
    });

    it('sem resposta, guarda o que foi digitado e tenta de novo como o mesmo envio', async () => {
      setup();
      const container = preencher();
      protocolar();
      const primeiro = await payloadEnviado();
      falharEnvio(new ApiError('Sem resposta do servidor', 0, 'NETWORK_ERROR'));

      expect(screen.getByRole('alert')).toHaveTextContent(/não será criado outra vez/);
      expect(screen.getByLabelText(/^Nome/)).toHaveValue('contrato');
      // O mesmo ficheiro, retirado e escolhido de novo, continua sendo o mesmo envio.
      fireEvent.click(screen.getByRole('button', { name: 'Remover documento' }));
      attachFile(container);
      protocolar();
      const segundo = await payloadEnviado(2);

      expect(primeiro.envioId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(segundo.envioId).toBe(primeiro.envioId);
    });

    it('outro ficheiro é outro envio', async () => {
      setup();
      const container = preencher();
      protocolar();
      const primeiro = await payloadEnviado();
      falharEnvio(new ApiError('Sem resposta do servidor', 0, 'NETWORK_ERROR'));
      removerDocumento();
      attachFile(container, 'contrato.pdf', 2);
      protocolar();

      expect((await payloadEnviado(2)).envioId).not.toBe(primeiro.envioId);
    });

    it('recusado pela API, mostra o motivo', async () => {
      setup();
      preencher();
      protocolar();
      await payloadEnviado();
      falharEnvio(new ApiError('Tipo documental inativo', 400, 'BADREQUEST'));

      expect(screen.getByRole('alert')).toHaveTextContent('Tipo documental inativo');
      expect(screen.getByRole('alert')).not.toHaveTextContent(/outra vez/);
    });

    it('mostra o progresso e não deixa mexer nos campos', () => {
      setup();
      (useUploadDocument as jest.Mock).mockReturnValue({ mutate: mockMutate, isPending: true, progresso: 40 });
      const { rerender } = renderForm();
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
      expect(screen.getByLabelText(/^Nome/)).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Protocolando…' })).toBeDisabled();

      (useUploadDocument as jest.Mock).mockReturnValue({ mutate: mockMutate, isPending: true, progresso: 100 });
      rerender(<UploadDocumentForm onRegistrado={onRegistrado} onNovo={onNovo} />);
      expect(screen.getByRole('status')).toHaveTextContent('Registrando o documento…');
    });

    it('registrado, entrega o que a API gravou', async () => {
      setup();
      preencher();
      protocolar();
      await payloadEnviado();
      const documento = { id: 'doc-1', numeroProtocolo: '2026/000413' };
      const [, callbacks] = mockMutate.mock.calls[0] as [unknown, Callbacks];
      act(() => callbacks.onSuccess(documento));

      expect(onRegistrado).toHaveBeenCalledWith(documento);
    });
  });

  describe('vários documentos', () => {
    interface Enviado {
      readonly envioId: string;
      readonly nome: string;
      readonly [campo: string]: unknown;
    }
    interface Resposta {
      readonly resolve: (documento: unknown) => void;
      readonly reject: (error: unknown) => void;
    }
    let respostas: Resposta[];

    beforeEach(() => {
      respostas = [];
      mockMutateAsync.mockReset();
      mockMutateAsync.mockImplementation(
        () => new Promise((resolve, reject) => respostas.push({ resolve, reject })),
      );
    });

    const enviados = () => (mockMutateAsync.mock.calls as [Enviado][]).map(([pedido]) => pedido);
    const pdf = (nome: string) => new File(['conteudo'], nome, { type: 'application/pdf', lastModified: 1 });
    const cartao = (nome: string) => within(screen.getByRole('group', { name: nome }));
    const nomeDe = (documento: string) => cartao(documento).getByLabelText(/^Nome/);
    const sairPeloLink = () => fireEvent.click(screen.getByRole('link', { name: 'Fora daqui' }));

    function anexar(...files: File[]) {
      fireEvent.change(document.querySelector('input[type="file"]') as Element, { target: { files } });
    }

    function preencher(...nomes: string[]) {
      setup();
      const tela = renderForm();
      anexar(...nomes.map(pdf));
      preencherObrigatorios();
      marcarAvulso();
      return tela;
    }

    async function enviar(quantos: number) {
      fireEvent.click(screen.getByRole('button', { name: `Protocolar ${quantos} documentos` }));
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    }

    /** A API responde ao envio em curso, e o seguinte começa. */
    async function responder(vez: number, resultado: string | ApiError) {
      await act(async () => {
        if (resultado instanceof ApiError) respostas[vez - 1].reject(resultado);
        else {
          respostas[vez - 1].resolve({ id: `doc-${vez}`, nome: enviados()[vez - 1].nome, numeroProtocolo: resultado });
        }
      });
    }

    it('cada um com o próprio nome e envio, um de cada vez, com os mesmos campos', async () => {
      preencher('ata.pdf', 'contrato.pdf', 'recibo.pdf');
      expect(nomeDe('ata.pdf')).toHaveValue('ata');
      fireEvent.change(nomeDe('contrato.pdf'), { target: { value: 'Contrato da limpeza' } });
      await enviar(3);

      expect(screen.getByRole('heading', { name: 'Protocolando documento 1 de 3' })).toHaveFocus();
      expect(mockMutateAsync).toHaveBeenCalledTimes(1);
      await responder(1, '2026/000001');
      expect(mockMutateAsync).toHaveBeenCalledTimes(2);
      await responder(2, '2026/000002');
      await responder(3, '2026/000003');

      expect(enviados().map(({ nome }) => nome)).toEqual(['ata', 'Contrato da limpeza', 'recibo']);
      expect(new Set(enviados().map(({ envioId }) => envioId)).size).toBe(3);
      for (const enviado of enviados()) {
        expect(enviado).toMatchObject({
          tipoDocumentalId: 'tipo-oficio',
          origem: 'NATO_DIGITAL',
          fundamento: 'DADOS_PESSOAIS',
          departamentoId: 'dept-1',
        });
      }
      expect(screen.getByRole('heading', { name: '3 documentos protocolados' })).toHaveFocus();
      for (const numero of ['2026/000001', '2026/000002', '2026/000003']) {
        expect(screen.getByText(numero)).toBeInTheDocument();
      }
      expect(screen.getByRole('link', { name: 'Ver documento Contrato da limpeza' })).toHaveAttribute(
        'href',
        '/documents/doc-2',
      );
      expect(mockMutate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Protocolar outros documentos' }));
      expect(onNovo).toHaveBeenCalledTimes(1);
    });

    it('dois cliques seguidos fazem um envio só de cada', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      const botao = screen.getByRole('button', { name: 'Protocolar 2 documentos' });
      fireEvent.click(botao);
      fireEvent.click(botao);
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
      await act(async () => {});

      expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    });

    it('o ajuste de um vale só para ele, e os outros seguem os campos de todos', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      const contrato = cartao('contrato.pdf');
      fireEvent.click(contrato.getByRole('button', { name: 'Ajustar só este' }));
      expect(contrato.getByLabelText('Tipo documental')).toHaveTextContent('Ofício');
      fireEvent.click(contrato.getByLabelText('Tipo documental'));
      fireEvent.click(contrato.getByRole('option', { name: 'Contrato' }));
      expect(contrato.getByText('Só deste: Tipo documental')).toBeInTheDocument();
      expect(cartao('ata.pdf').getByText('Usa os campos de todos')).toBeInTheDocument();

      await enviar(2);
      await responder(1, '2026/000001');

      expect(enviados()).toMatchObject([
        { nome: 'ata', tipoDocumentalId: 'tipo-oficio' },
        { nome: 'contrato', tipoDocumentalId: 'tipo-contrato', dataDocumento: hojeNoFusoDaInstancia() },
      ]);
    });

    it('a falha de um não para os outros, e só ele é tentado de novo, como o mesmo envio', async () => {
      preencher('ata.pdf', 'contrato.pdf', 'recibo.pdf');
      await enviar(3);
      await responder(1, '2026/000001');
      await responder(2, new ApiError('Tipo documental inativo', 400, 'BADREQUEST'));
      await responder(3, '2026/000003');

      expect(screen.getByRole('heading', { name: '2 de 3 documentos protocolados' })).toHaveFocus();
      expect(screen.getByText('Tipo documental inativo')).toBeInTheDocument();
      expect(screen.getByText('2026/000001')).toBeInTheDocument();
      expect(hasUnsavedChanges()).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(4));
      expect(enviados()[3]).toEqual(enviados()[1]);
      await responder(4, '2026/000004');
      expect(screen.getByRole('heading', { name: '3 documentos protocolados' })).toBeInTheDocument();
      expect(mockMutateAsync).toHaveBeenCalledTimes(4);
      expect(hasUnsavedChanges()).toBe(false);
    });

    it('sem resposta, diz que tentar de novo não duplica; recusado de vez, o próximo é outro envio', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      await enviar(2);
      await responder(1, new ApiError('Sem resposta do servidor', 0, 'NETWORK_ERROR'));
      await responder(2, new ApiError('Já registrado e excluído', 409, 'CONFLICT'));
      expect(screen.getAllByText(/não será criado outra vez/)).toHaveLength(1);

      fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(3));
      await responder(3, '2026/000001');

      const [ata, contrato, ataDeNovo, contratoDeNovo] = enviados();
      expect(ataDeNovo.envioId).toBe(ata.envioId);
      expect(contratoDeNovo.envioId).not.toBe(contrato.envioId);
    });

    it('deixa corrigir só o que falhou, sem reenviar nem esconder os registrados', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      fireEvent.change(nomeDe('contrato.pdf'), { target: { value: 'Contrato da limpeza' } });
      await enviar(2);
      await responder(1, '2026/000001');
      await responder(2, new ApiError('Tipo documental inativo', 400, 'BADREQUEST'));
      fireEvent.click(screen.getByRole('button', { name: 'Corrigir o que falhou' }));

      expect(screen.getByText('2026/000001')).toBeInTheDocument();
      expect(screen.getByText('contrato.pdf')).toBeInTheDocument();
      expect(screen.queryByText('ata.pdf')).not.toBeInTheDocument();
      expect(screen.getByLabelText(/^Nome/)).toHaveValue('Contrato da limpeza');
      escolher(/^Tipo documental/, 'Contrato');
      protocolar();
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(3));
      await responder(3, '2026/000002');

      expect(enviados()[2]).toMatchObject({ nome: 'Contrato da limpeza', tipoDocumentalId: 'tipo-contrato' });
      expect(screen.getByRole('heading', { name: '2 documentos protocolados' })).toBeInTheDocument();
      expect(screen.getByText('2026/000001')).toBeInTheDocument();
      expect(screen.getByText('2026/000002')).toBeInTheDocument();
    });

    it('recusa cada um pelo motivo dele, sem descartar os outros', () => {
      setup();
      renderForm();
      const grande = pdf('grande.pdf');
      Object.defineProperty(grande, 'size', { value: 26_214_401 });
      anexar(pdf('ata.pdf'), grande, new File(['x'], 'programa.zip', { type: 'application/zip' }), pdf('contrato.pdf'));
      anexar(pdf('recibo.pdf'), pdf('ata.pdf'));

      expect(screen.getByRole('alert')).toHaveTextContent('ata.pdf: Já foi escolhido.');
      expect(screen.getAllByLabelText(/^Nome/).map((campo) => (campo as HTMLInputElement).value)).toEqual([
        'ata',
        'contrato',
        'recibo',
      ]);
      anexar(grande, new File(['x'], 'programa.zip', { type: 'application/zip' }));
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^grande\.pdf: Documento maior que 25MB/),
          expect.stringMatching(/^programa\.zip: Tipo de documento não permitido/),
        ]),
      );
    });

    it('aceita até 20 de uma vez, também arrastados, e diz quantos ficaram de fora', () => {
      setup();
      renderForm();
      const files = Array.from({ length: 23 }, (_, i) => pdf(`doc-${i + 1}.pdf`));
      fireEvent.drop(screen.getByText(/^Arraste documentos/), { dataTransfer: { files } });

      expect(screen.getAllByLabelText(/^Nome/)).toHaveLength(20);
      expect(screen.getByRole('alert')).toHaveTextContent(
        '3 documentos, a partir de doc-21.pdf, ficaram de fora: são no máximo 20 por vez.',
      );
      expect(screen.queryByRole('button', { name: 'Adicionar documentos' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Protocolar 20 documentos' })).toBeInTheDocument();
    });

    it('não envia nenhum enquanto falta o nome de um, e leva até ele', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      fireEvent.change(nomeDe('contrato.pdf'), { target: { value: ' ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Protocolar 2 documentos' }));

      expect(await screen.findByText('Informe o nome')).toBeInTheDocument();
      await waitFor(() => expect(nomeDe('contrato.pdf')).toHaveFocus());
      expect(nomeDe('contrato.pdf')).toHaveAccessibleDescription('Informe o nome');
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });

    it('nada do que foi digitado se perde ao passar de um a vários e de volta', async () => {
      preencher('ata.pdf');
      fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Ata de abril' } });
      anexar(pdf('contrato.pdf'));
      expect(nomeDe('ata.pdf')).toHaveValue('Ata de abril');
      expect(nomeDe('contrato.pdf')).toHaveValue('contrato');

      const contrato = cartao('contrato.pdf');
      fireEvent.click(contrato.getByRole('button', { name: 'Ajustar só este' }));
      fireEvent.click(contrato.getByLabelText('Tipo documental'));
      fireEvent.click(contrato.getByRole('option', { name: 'Contrato' }));
      fireEvent.change(nomeDe('contrato.pdf'), { target: { value: 'Contrato da limpeza' } });
      fireEvent.click(screen.getByRole('button', { name: 'Remover ata.pdf' }));

      expect(screen.getByLabelText(/^Nome/)).toHaveValue('Contrato da limpeza');
      protocolar();
      expect(await payloadEnviado()).toMatchObject({ nome: 'Contrato da limpeza', tipoDocumentalId: 'tipo-contrato' });
    });

    it('o ajuste que voltou ao formulário e mudou lá não reaparece ao juntar outro', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      const ata = cartao('ata.pdf');
      fireEvent.click(ata.getByRole('button', { name: 'Ajustar só este' }));
      fireEvent.click(ata.getByLabelText('Tipo documental'));
      fireEvent.click(ata.getByRole('option', { name: 'Contrato' }));
      fireEvent.change(nomeDe('ata.pdf'), { target: { value: 'Foo' } });
      fireEvent.click(screen.getByRole('button', { name: 'Remover contrato.pdf' }));
      escolher(/^Tipo documental/, 'Ofício');
      fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'ata' } });
      anexar(pdf('recibo.pdf'));

      expect(nomeDe('ata.pdf')).toHaveValue('ata');
      await enviar(2);
      expect(enviados()[0]).toMatchObject({ nome: 'ata', tipoDocumentalId: 'tipo-oficio' });
    });

    it('não aceita de novo um que já foi protocolado', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      await enviar(2);
      await responder(1, '2026/000001');
      await responder(2, new ApiError('Tipo documental inativo', 400, 'BADREQUEST'));
      fireEvent.click(screen.getByRole('button', { name: 'Corrigir o que falhou' }));
      anexar(pdf('ata.pdf'));

      expect(screen.getByRole('alert')).toHaveTextContent('ata.pdf: Já foi protocolado.');
    });

    it('a falha de um envio anterior, de um só, não volta depois de enviar vários', async () => {
      preencher('ata.pdf');
      protocolar();
      await waitFor(() => expect(mockMutate).toHaveBeenCalled());
      const [, { onError, onSettled }] = mockMutate.mock.calls[0];
      act(() => {
        onError(new ApiError('Tipo documental inativo', 400, 'BADREQUEST'));
        onSettled();
      });
      expect(screen.getByText('Tipo documental inativo')).toBeInTheDocument();
      anexar(pdf('contrato.pdf'));
      await enviar(2);
      await responder(1, '2026/000001');
      await responder(2, new ApiError('Sem resposta do servidor', 0, 'NETWORK_ERROR'));
      fireEvent.click(screen.getByRole('button', { name: 'Corrigir o que falhou' }));

      expect(screen.queryByText('Tipo documental inativo')).not.toBeInTheDocument();
    });

    it('confirmada a saída, os que faltam não vão, mesmo com a tela ainda aberta', async () => {
      preencher('ata.pdf', 'contrato.pdf');
      render(<a href="/dashboard">Fora daqui</a>);
      await enviar(2);
      sairPeloLink();
      fireEvent.click(screen.getByRole('button', { name: 'Sair e parar o envio' }));
      await responder(1, '2026/000001');

      expect(mockMutateAsync).toHaveBeenCalledTimes(1);
      expect(screen.getByText('O envio parou antes deste documento.')).toBeInTheDocument();
    });

    it('sair durante o envio pergunta antes; quem sai para os que faltam', async () => {
      const { unmount } = preencher('ata.pdf', 'contrato.pdf');
      render(<a href="/dashboard">Fora daqui</a>);
      await enviar(2);

      sairPeloLink();
      expect(screen.getByRole('dialog', { name: 'Sair durante o envio?' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Continuar aqui' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      unmount();
      await responder(1, '2026/000001');
      expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    });
  });
});
