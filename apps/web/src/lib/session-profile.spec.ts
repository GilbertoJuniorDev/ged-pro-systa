import { apiClient } from './api-client';
import { isProfileStale, refreshProfile, selectDepartment } from './session-profile';

jest.mock('./api-client', () => ({ apiClient: { get: jest.fn() } }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const NOW = 1_800_000_000_000;

const get = jest.mocked(apiClient.get);

function me(departamentos: readonly { id: string; nome: string }[]) {
  get.mockResolvedValue({ permissoes: ['P'], modulos: ['documentos'], departamentos, modoUso: 'RED' });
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

describe('isProfileStale', () => {
  it.each([
    ['an old session, without the mark', {}, true],
    ['a profile checked 59 s ago', { profileCheckedAt: NOW - 59_000 }, false],
    ['a profile checked 60 s ago', { profileCheckedAt: NOW - 60_000 }, true],
  ])('should answer for %s', (_case, token, expected) => {
    expect(isProfileStale(token)).toBe(expected);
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
