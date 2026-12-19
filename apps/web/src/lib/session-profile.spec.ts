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
    expect(get).toHaveBeenCalledWith('/auth/me', { token: 't' });
  });

  it('should keep the choice and the profile when the API does not answer', async () => {
    get.mockRejectedValue(new Error('fora do ar'));

    const token = await refreshProfile({ departamentos: [FIN, RH], selectedDepartmentId: RH.id });

    expect(token).toMatchObject({ departamentos: [FIN, RH], selectedDepartmentId: RH.id });
    // Espera a próxima janela em vez de martelar a API a cada tela.
    expect(isProfileStale(token)).toBe(false);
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
