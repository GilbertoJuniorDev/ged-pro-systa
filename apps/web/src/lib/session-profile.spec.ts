import { apiClient } from './api-client';
import { isProfileStale, refreshProfile, selectDepartment, sessionUserOf, updateSession } from './session-profile';

jest.mock('./api-client', () => ({ apiClient: { get: jest.fn() } }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const NOW = 1_800_000_000_000;

const get = jest.mocked(apiClient.get);

function me(departamentos: readonly { id: string; nome: string }[]) {
  get.mockResolvedValue({ permissoes: ['P'], permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'], modulos: ['documentos'], departamentos, modoUso: 'RED' });
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('refreshProfile', () => {
  it('should leave a department that was inactivated or unlinked', async () => {
    me([FIN, { id: 'dept-jur', nome: 'Jurídico' }]);

    const token = await refreshProfile({
      accessToken: 't',
      departamentos: [FIN, RH],
      selectedDepartmentId: RH.id,
    });

    expect(token).toMatchObject({ selectedDepartmentId: null, modoUso: 'RED', permissoes: ['P'] });
    expect(get).toHaveBeenCalledWith('/auth/me', expect.objectContaining({ token: 't' }));
  });

  it('should follow a perfil given or taken away since the login', async () => {
    get.mockResolvedValue({
      role: 'ADMIN', permissoes: [], permissoesDaEmpresa: ['TROCAR_MODO_USO'], modulos: [], departamentos: [], modoUso: 'GED',
    });
    const token = await refreshProfile({ role: 'VIEWER', permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'] });
    expect(sessionUserOf(token)).toMatchObject({ role: 'ADMIN', permissoesDaEmpresa: ['TROCAR_MODO_USO'] });
  });

  it('should keep the choice and the profile when the API does not answer', async () => {
    get.mockRejectedValue(new Error('fora do ar'));

    const token = await refreshProfile({ departamentos: [FIN, RH], selectedDepartmentId: RH.id });

    expect(token).toMatchObject({ departamentos: [FIN, RH], selectedDepartmentId: RH.id });
    // Espera a próxima janela em vez de martelar a API a cada tela.
    expect(isProfileStale(token)).toBe(false);
  });
});

describe('refreshProfile with an API that hangs', () => {
  it('should give up in a few seconds and keep the choice and the profile', async () => {
    const prazo = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    get.mockImplementation((_path, options) =>
      options?.signal?.aborted ? Promise.reject(new Error('prazo')) : new Promise(() => {}),
    );

    const token = await refreshProfile({ departamentos: [FIN, RH], selectedDepartmentId: RH.id });

    expect(prazo.mock.calls[0]?.[0]).toBeLessThanOrEqual(5_000);
    expect(token).toMatchObject({ departamentos: [FIN, RH], selectedDepartmentId: RH.id });
    expect(isProfileStale(token)).toBe(false);
    prazo.mockRestore();
  });
});

describe('updateSession', () => {
  const token = { sub: 'u1', name: 'Ana', departamentos: [FIN, RH], selectedDepartmentId: FIN.id };

  it('should show the new name of the signed-in person and re-read the profile', async () => {
    me([FIN, RH]);
    expect(await updateSession(token, { name: 'Ana Souza' })).toMatchObject({
      name: 'Ana Souza',
      permissoes: ['P'],
      selectedDepartmentId: FIN.id,
    });
  });

  it.each([[{}], [null], [{ name: '' }], [{ name: 7 }]])('should keep the name for %j', async (pedido) => {
    me([FIN, RH]);
    expect(await updateSession(token, pedido)).toMatchObject({ name: 'Ana' });
  });

  it('should still switch the department', async () => {
    me([FIN, RH]);
    expect(await updateSession(token, { selectedDepartmentId: RH.id })).toMatchObject({
      name: 'Ana',
      selectedDepartmentId: RH.id,
    });
  });
});

describe('sessionUserOf', () => {
  it('should identify the signed-in person, so that the screens recognise them', () => {
    expect(sessionUserOf({ sub: 'u1', role: 'ADMIN' })).toMatchObject({ id: 'u1', sub: 'u1', role: 'ADMIN' });
  });
});

it('should open nothing by the perfil da empresa to a session that does not know it yet', () => {
  expect(sessionUserOf({ sub: 'u1', role: 'ADMIN' }).permissoesDaEmpresa).toEqual([]);
});

describe('isProfileStale', () => {
  it.each([
    ['an old session, without the mark', {}, true],
    ['a profile checked 59 s ago', { profileCheckedAt: NOW - 59_000 }, false],
    ['a profile checked 60 s ago', { profileCheckedAt: NOW - 60_000 }, true],
  ])('should answer for %s', (_case, token, expected) => {
    expect(isProfileStale(token)).toBe(expected);
  });
});

/**
 * O token inteiro vai no cookie, a cada requisição, e o Node recusa mais de 16 KB de cabeçalhos
 * (431): a pessoa não abre mais nenhuma tela. Com sigla, ícone e cor isso acontecia com uns 80
 * departamentos. Um campo a mais aqui custa um campo por departamento: busque-o com
 * `useDepartmentDetails` ou, no servidor, `fetchDepartmentDetails`.
 */
describe('fields kept per department in the token', () => {
  const COMPLETO = { ...FIN, sigla: 'FIN', icone: 'moedas', cor: 'verde' } as const;

  it('should be only id and nome after the profile is read', async () => {
    me([COMPLETO]);
    const token = await refreshProfile({ accessToken: 't' });
    expect(token.departamentos).toEqual([{ id: FIN.id, nome: FIN.nome }]);
  });

  it('should be only id and nome on login, and in a session that already has more', () => {
    const token = selectDepartment({ departamentos: [COMPLETO] }, FIN.id);
    expect(token.departamentos).toEqual([{ id: FIN.id, nome: FIN.nome }]);
  });
});

describe('selectDepartment', () => {
  it('should accept a department of the user', () => {
    expect(selectDepartment({ departamentos: [FIN, RH], selectedDepartmentId: FIN.id }, RH.id)).toMatchObject(
      { selectedDepartmentId: RH.id },
    );
  });

  // No login, o pedido é o último departamento usado no dispositivo.
  it.each([
    ['open it', [FIN, RH], RH.id],
    ['ask again when it was inactivated or unlinked', [FIN, { id: 'dept-jur', nome: 'Jurídico' }], null],
    ['enter the only one left', [FIN], FIN.id],
  ])('should, for the last department used, %s', (_case, departamentos, expected) => {
    expect(selectDepartment({ departamentos }, RH.id)).toMatchObject({ selectedDepartmentId: expected });
  });

  it('should keep the current one when the requested is not available', () => {
    expect(
      selectDepartment({ departamentos: [FIN, RH], selectedDepartmentId: FIN.id }, 'dept-alheio'),
    ).toMatchObject({ selectedDepartmentId: FIN.id });
  });

  it('should send the old admin view, without a department, to the selection', () => {
    const token = selectDepartment({
      departamentos: [FIN, RH],
      selectedDepartmentId: null,
      viewMode: 'admin',
    });

    expect(token).toMatchObject({ selectedDepartmentId: null });
    expect(token).not.toHaveProperty('viewMode');
  });
});
