import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { AUDIT_ACTIONS } from '@ged/types';
import type { AuditLogDto } from '@/types';
import { apiClient } from '@/lib/api-client';
import { AuditLogTable } from './audit-log-table';
import { acaoLabel } from './audit-vocabulary';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ apiClient: { get: jest.fn() } }));

const api = jest.mocked(apiClient);
const REGISTRO: AuditLogDto = {
  id: 'log-1', usuarioId: 'u1', usuarioNome: 'Ana Lima', acao: 'ATUALIZAR_USUARIO', entidade: 'User', entidadeId: 'u2', pessoaNome: 'Beto Reis', ipCliente: '10.0.0.1',
  userAgent: 'Firefox', dadosAnteriores: null, dadosNovos: null, itemSigiloso: false, createdAt: '2026-06-15T12:00:00Z',
};

async function listar(registro: Partial<AuditLogDto>, modoUso = 'GED'): Promise<void> {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { id: 'admin', superAdmin: true, modoUso, accessToken: 't' } },
  });
  api.get.mockResolvedValue({ data: [{ ...REGISTRO, ...registro }], total: 1, page: 1, limit: 20 });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuditLogTable />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
}

/** Abre o registro e devolve a janela. */
async function abrir(registro: Partial<AuditLogDto>, modoUso?: string): Promise<HTMLElement> {
  await listar(registro, modoUso);
  fireEvent.click(within(screen.getByRole('table')).getByRole('button'));
  return screen.getByRole('dialog', { name: 'Detalhes do registro' });
}

/** [campo, valor antigo, valor novo] de cada linha. */
const alteracoes = (janela: HTMLElement): (string | null)[][] =>
  within(within(janela).getByRole('table', { name: 'Alterações' }))
    .getAllByRole('row')
    .slice(1)
    .map((linha) =>
      within(linha)
        .getAllByRole('cell')
        .map((celula) => celula.lastElementChild?.textContent ?? null),
    );

beforeEach(() => jest.resetAllMocks());

describe('ações', () => {
  it.each([
    ['LOGIN', 'Entrou no sistema'],
    ['REENVIAR_CONVITE', 'Reenviou Convite a usuário'],
    ['ACEITAR_CONVITE', 'Aceitou o Convite e criou a senha'],
    ['CRIAR_DOSSIE', 'Criou Dossiê'],
    ['system_appearance.colors_updated', 'Alterou cores do Sistema'],
    ['PURGAR_DOCUMENTO', 'Apagou Documento de vez da Lixeira'],
    // Nomes que versões antigas gravaram.
    ['ATRIBUIR_PERMISSAO', 'Deu permissão a usuário'],
  ])('should show %s as "%s"', async (acao, texto) => {
    await listar({ acao });
    expect(screen.getAllByRole('cell')[1]).toHaveTextContent(texto);
    expect(screen.queryByText(acao)).not.toBeInTheDocument();
  });

  it('should name in Portuguese everything the API records', () => {
    const comCodigo = AUDIT_ACTIONS.filter((acao) => /[_.]|^[A-Z]+$/.test(acaoLabel(acao)));
    expect(comCodigo).toEqual([]);
  });

  it.each([
    ['ARQUIVAR_LOTE', 'Arquivar lote (ARQUIVAR_LOTE)'],
    ['modulo.nova_acao', 'Modulo nova acao (modulo.nova_acao)'],
    ['constructor', 'Constructor (constructor)'],
  ])('should show an unknown action, %s, legibly and with its original name', async (acao, texto) => {
    await listar({ acao, entidade: 'CoisaNova' });
    expect(screen.getAllByRole('cell')[1]).toHaveTextContent(texto);
    expect(screen.getAllByRole('cell')[2]).toHaveTextContent('CoisaNova');
  });

  it('should keep the recorded codes in the details, where the filters can be copied from', async () => {
    const janela = await abrir({ acao: 'CRIAR_DOSSIE', entidade: 'Dossie' });
    expect(janela).toHaveAccessibleDescription(/Criou Dossiê/);
    expect(within(janela).getByText('CRIAR_DOSSIE')).toBeInTheDocument();
    expect(within(janela).getByText('Dossie')).toBeInTheDocument();
    expect(within(janela).getByText('Este registro não guarda alterações de campos.')).toBeInTheDocument();
  });
});

describe('as pessoas', () => {
  const celula = (i: number) => screen.getAllByRole('cell')[i]?.lastElementChild;

  it('should name who acted and the affected person in the list, and keep their IDs in the details', async () => {
    const janela = await abrir({ acao: 'CONCEDER_PERFIL' });
    expect(celula(3)).toHaveTextContent(/^Beto Reis$/);
    expect(celula(4)).toHaveTextContent(/^Ana Lima$/);
    const dados = within(janela).getByRole('region', { name: 'Dados do registro' });
    expect(dados).toHaveTextContent('Feito porAna Lima');
    expect(dados).toHaveTextContent('Usuário afetadoBeto Reis');
    expect(dados).toHaveTextContent('ID do itemu2');
    expect(dados).toHaveTextContent('ID do usuáriou1');
  });

  it('should show the ID where no name was kept', async () => {
    const janela = await abrir({ usuarioNome: null, pessoaNome: null });
    expect(celula(3)).toHaveTextContent(/^u2$/);
    expect(celula(4)).toHaveTextContent(/^u1$/);
    expect(janela).not.toHaveTextContent('Usuário afetado');
  });
});

it('should search by the code and clear what was typed', async () => {
  await listar({});
  const codigo = screen.getByLabelText('Código da ação');
  fireEvent.change(codigo, { target: { value: ' CRIAR_DOSSIE ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
  await waitFor(() =>
    expect(api.get).toHaveBeenLastCalledWith('/audit-logs?acao=CRIAR_DOSSIE&page=1&limit=20', expect.anything()),
  );

  fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
  expect(codigo).toHaveValue('');
});

describe('item sigiloso', () => {
  // Como a API o manda: sem o id e sem os valores.
  const OCULTO = {
    acao: 'EXCLUIR_DOCUMENTO', entidade: 'Document', entidadeId: null, pessoaNome: null, dadosAnteriores: null, dadosNovos: null, itemSigiloso: true,
  };

  it('should say it in the list, to who sees it and to who hears it', async () => {
    await listar(OCULTO);
    const celulas = screen.getAllByRole('cell');
    expect(celulas[3]?.lastElementChild).toHaveTextContent(/^Item sigiloso$/);
    expect(celulas[6]?.lastElementChild).toHaveTextContent(/^Ocultas$/);
    expect(screen.getByRole('button', { name: /Enviou Documento à Lixeira, item sigiloso$/ })).toBeInTheDocument();
  });

  it('should explain it in the details, and keep who, what and when', async () => {
    const janela = await abrir(OCULTO);
    expect(janela).toHaveTextContent(
      'Item sigilosoVocê não pode abrir este documento. O ID dele e o que o registro guarda ficam ocultos.',
    );
    expect(within(janela).queryByText('Este registro não guarda alterações de campos.')).not.toBeInTheDocument();
    expect(within(janela).queryByRole('table')).not.toBeInTheDocument();
    const dados = within(janela).getByRole('region', { name: 'Dados do registro' });
    expect(dados).toHaveTextContent('ID do itemItem sigiloso');
    expect(dados).toHaveTextContent('ID do usuáriou1');
    expect(dados).toHaveTextContent('Endereço IP10.0.0.1');
    expect(janela).toHaveAccessibleDescription(/Enviou Documento à Lixeira.*2026/);
  });

  it('should not say it of an item that is not hidden', async () => {
    const janela = await abrir({ entidade: 'Document', entidadeId: null });
    expect(document.body).not.toHaveTextContent(/sigiloso/i);
    expect(within(janela).getByText('Este registro não guarda alterações de campos.')).toBeInTheDocument();
  });
});

describe('alterações', () => {
  it('should show field, old value and new value in words, apart from what did not change', async () => {
    const janela = await abrir({
      acao: 'ATUALIZAR_DOCUMENTO',
      entidade: 'Document',
      dadosAnteriores: { nome: 'Contrato', nivelAcesso: 'PUBLICO', isActive: true, descricao: null, acessoUsuarioIds: [] },
      dadosNovos: { nome: 'Contrato', nivelAcesso: 'SIGILOSO', isActive: false, descricao: 'Revisto', acessoUsuarioIds: ['u7', 'u8'] },
    });
    expect(alteracoes(janela)).toEqual([
      ['Nível de acesso', 'Público', 'Sigiloso'],
      ['Ativo', 'Sim', 'Não'],
      ['Descrição', 'Vazio', 'Revisto'],
      ['Usuários com acesso (IDs)', 'Nenhum', 'u7, u8'],
    ]);
    const iguais = within(janela).getByRole('region', { name: 'Sem alteração' });
    expect(iguais).toHaveTextContent('NomeContrato');
  });

  it('should show the Fundamento in words', async () => {
    const janela = await abrir({
      acao: 'ATUALIZAR_DOCUMENTO',
      entidade: 'Document',
      dadosAnteriores: { fundamento: 'SEGREDO_COMERCIAL', fundamentoTexto: null },
      dadosNovos: { fundamento: 'OUTRO', fundamentoTexto: 'Acordo com o cliente' },
    });
    expect(alteracoes(janela)).toEqual([
      ['Fundamento', 'Segredo comercial', 'Outro'],
      ['Texto do Fundamento', 'Vazio', 'Acordo com o cliente'],
    ]);
  });

  it('should show the departamentos adicionais by name, with the type of each', async () => {
    const janela = await abrir({
      acao: 'ATUALIZAR_ARQUIVO',
      entidade: 'Arquivo',
      dadosAnteriores: { departamentosAdicionais: ['Recursos Humanos: Leitura'] },
      dadosNovos: { departamentosAdicionais: ['Jurídico: Leitura', 'Recursos Humanos: Edição'] },
    });
    expect(alteracoes(janela)).toEqual([
      ['Departamentos adicionais', 'Recursos Humanos: Leitura', 'Jurídico: Leitura, Recursos Humanos: Edição'],
    ]);
  });

  it('should tell a field that was not recorded from an empty one', async () => {
    const janela = await abrir({
      acao: 'REABRIR_DOSSIE',
      dadosAnteriores: { status: 'ENCERRADO', dataEncerramento: '2026-06-15' },
      dadosNovos: { status: 'ABERTO', motivo: 'Faltou um anexo' },
    });
    expect(alteracoes(janela)).toEqual([
      ['Situação', 'Encerrado', 'Aberto'],
      ['Data de encerramento', '15/06/2026', 'Não registrado'],
      ['Motivo', 'Não registrado', 'Faltou um anexo'],
    ]);
  });

  it('should show the values of something created or removed', async () => {
    const janela = await abrir({
      acao: 'subscription.created', entidade: 'subscription', dadosNovos: { status: 'TRIAL', valor: '1500.00' },
    });
    expect(alteracoes(janela)).toEqual([
      ['Situação', '—', 'Em teste'],
      ['Valor', '—', 'R$\u00a01.500,00'],
    ]);
  });

  // Data de nascimento e sexo saíram do cadastro (#81), mas não do que já foi registrado.
  it('should open an old record that mentions fields the system no longer keeps', async () => {
    const janela = await abrir({
      dadosAnteriores: { cpf: null, dataNascimento: '1990-05-15', sexo: 'F' },
      dadosNovos: { cpf: '52998224725', dataNascimento: '1990-05-16T00:00:00.000Z', sexo: 'O' },
    });
    expect(alteracoes(janela)).toEqual([
      ['CPF', 'Vazio', '52998224725'],
      ['Data de nascimento', '15/05/1990', '16/05/1990'],
      ['Sexo', 'Feminino', 'Outro'],
    ]);
  });

  it('should show unknown fields and values with their original names', async () => {
    const janela = await abrir({
      dadosAnteriores: { campoNovo: 1, nivelAcesso: 'ULTRA', toString: 'a', vigenteDesde: 'sem data' },
      dadosNovos: { campoNovo: { x_y: true, fase: 'CORRENTE' }, nivelAcesso: 'PUBLICO', toString: 'b', vigenteDesde: '2026-01-31' },
    });
    expect(alteracoes(janela)).toEqual([
      ['campoNovo', '1', 'x_y: Sim; Fase: Corrente'],
      ['Nível de acesso', 'ULTRA', 'Público'],
      ['toString', 'a', 'b'],
      ['Vigente desde', 'sem data', '31/01/2026'],
    ]);
  });

  // O texto digitado é prova: só campo de data é reescrito como data.
  it('should not rewrite a name that looks like a date', async () => {
    const janela = await abrir({ dadosAnteriores: { nome: '2026-01-31' }, dadosNovos: { nome: 'PUBLICO' } });
    expect(alteracoes(janela)).toEqual([['Nome', '2026-01-31', 'PUBLICO']]);
  });

  it('should show the day of a date saved as midnight, and the time of an instant', async () => {
    const janela = await abrir({
      dadosAnteriores: { lastPaymentDate: '2026-06-15T00:00:00.000Z', excluidoEm: null },
      dadosNovos: { lastPaymentDate: '2026-07-15', excluidoEm: '2026-07-15T14:30:00.000Z' },
    });
    const [pagamento, exclusao] = alteracoes(janela);
    expect(pagamento).toEqual(['Último pagamento', '15/06/2026', '15/07/2026']);
    expect(exclusao?.[2]).toMatch(/^1[45]\/07\/2026.*\d{2}:30/);
  });

  it('should tell what a system setting was and is', async () => {
    const janela = await abrir({
      acao: 'ATUALIZAR_CONFIGURACAO', entidade: 'SystemSetting', entidadeId: 'error_alert_email',
      dadosAnteriores: { error_alert_email: null }, dadosNovos: { error_alert_email: 'ti@ged.local' },
    });
    expect(alteracoes(janela)).toEqual([['E-mail dos alertas de erro', 'Vazio', 'ti@ged.local']]);
  });

  it('should never show secrets, at any depth, but say that they changed', async () => {
    const janela = await abrir({
      dadosAnteriores: { passwordHash: '$2b$10$antigo', conta: { refreshToken: 'abc123' }, senha: null },
      dadosNovos: { passwordHash: '$2b$10$novo', conta: { refreshToken: 'def456' }, senha: 'Segredo1' },
    });
    expect(alteracoes(janela)).toEqual([
      ['passwordHash', 'Oculto por segurança', 'Oculto por segurança'],
      ['conta', 'refreshToken: Oculto por segurança', 'refreshToken: Oculto por segurança'],
      ['senha', 'Vazio', 'Oculto por segurança'],
    ]);
    expect(janela.textContent).not.toMatch(/\$2b|abc123|def456|Segredo1/);
  });

  it.each(['pwd', 'MAIL_PASS', 'smtpPass', 'S3_ACCESS_KEY_ID', 'apiKey'])('should hide %s too', async (campo) => {
    const janela = await abrir({ dadosNovos: { [campo]: 'valor-secreto' } });
    expect(alteracoes(janela)).toEqual([[campo, '—', 'Oculto por segurança']]);
  });

  it('should name a permission in the words of the mode, with its code', async () => {
    const dadosNovos = { permissaoNome: 'DOCUMENT_SERIES_MANAGE' };
    const janela = await abrir({ acao: 'ASSIGN_PERMISSION', dadosNovos }, 'RED');
    expect(alteracoes(janela)).toEqual([['Permissão', '—', 'Gerenciar categorias (DOCUMENT_SERIES_MANAGE)']]);
  });

  it('should still tell what the records from before the perfis say', async () => {
    const papel = await abrir({ acao: 'ATUALIZAR_USUARIO', dadosAnteriores: { role: 'MANAGER' }, dadosNovos: { role: 'ADMIN' } });
    expect(alteracoes(papel)).toEqual([['Função', 'Gerente', 'Admin']]);
  });

  it.each([
    ['REVOKE_PERMISSION', 'UserPermission', 'Retirou permissão de usuário', { permissaoNome: 'DOCUMENTS_EDIT' },
      ['Permissão', 'Editar documentos (DOCUMENTS_EDIT)', '—']],
    ['DELETE_PERMISSION', 'Permission', 'Removeu permissão', { nome: 'LOGS_VIEW' }, ['Nome', 'Ver logs do sistema (LOGS_VIEW)', '—']],
    ['DELETE_PERMISSION', 'Permission', 'Removeu permissão', { nome: 'RELATORIOS' }, ['Nome', 'RELATORIOS', '—']],
    ['DELETE_PERMISSION', 'Permission', 'Removeu permissão', { moduloNome: 'Documentos' }, ['Módulo', 'Documentos', '—']],
  ])('should name what %s of %s took away', async (acao, entidade, nome, dadosAnteriores, esperado) => {
    const janela = await abrir({ acao, entidade, dadosAnteriores, dadosNovos: null });
    expect(alteracoes(janela)).toEqual([esperado]);
    expect(janela).toHaveAccessibleDescription(new RegExp(nome));
  });

  it('should tell what a perfil allowed before and after, in the words of the mode', async () => {
    const janela = await abrir({
      acao: 'ATUALIZAR_PERFIL', entidade: 'Perfil',
      dadosAnteriores: { nome: 'Gestor', escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'CLASSIFICAR', 'APROVAR_EXCLUSAO'] },
      dadosNovos: { nome: 'Gestão', escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'PERMISSAO_ANTIGA'] },
    }, 'RED');
    expect(alteracoes(janela)).toEqual([
      ['Nome', 'Gestor', 'Gestão'],
      ['Permissões', 'Visualizar, Definir categoria, Aprovar exclusão (só no GED)', 'Visualizar, PERMISSAO_ANTIGA'],
    ]);
    expect(janela).toHaveTextContent('Do departamento');
    expect(janela).toHaveAccessibleDescription(/Alterou perfil/);
  });

  it('should tell the perfis a removed person had', async () => {
    const janela = await abrir({
      acao: 'DELETAR_USUARIO', dadosNovos: null,
      dadosAnteriores: { perfilEmpresa: 'Auditor', perfisPorDepartamento: ['Financeiro: Consulta', 'RH: Gestor documental'] },
    });
    expect(alteracoes(janela)).toEqual([
      ['Perfil da empresa', 'Auditor', '—'],
      ['Perfis nos departamentos', 'Financeiro: Consulta, RH: Gestor documental', '—'],
    ]);
  });

  it('should count the changed fields in the list', async () => {
    await listar({ dadosAnteriores: { id: '1', nome: 'a' }, dadosNovos: { id: '1', nome: 'b' } });
    expect(screen.getByText('1 campo')).toBeInTheDocument();
  });
});
