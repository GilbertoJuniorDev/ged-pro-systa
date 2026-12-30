import type { MeResponseDto } from '@ged/types';
import { perfilCom } from '../../test/perfil';
import { apiClient } from './api-client';
import { isProfileStale, isSessionBehind, refreshProfile, sessionUserOf, updateSession } from './session-profile';

jest.mock('./api-client', () => ({ apiClient: { get: jest.fn() } }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };
const JUR = { id: 'dept-jur', nome: 'Jurídico' };
const NOW = 1_800_000_000_000;

const get = jest.mocked(apiClient.get);

/** O que `GET /auth/me` responde. */
function me(departamentos: readonly { id: string; nome: string }[], resto: Partial<MeResponseDto> = {}) {
  get.mockResolvedValue({
    sub: 'u1',
    email: 'ana@ged.local',
    role: 'VIEWER',
    permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'],
    departamentos: departamentos.map((departamento) => ({
      ...departamento, sigla: 'SIG', icone: 'moedas', cor: 'verde',
      perfil: { id: 'consulta', nome: 'Consulta' }, permissoes: ['VISUALIZAR', 'BAIXAR'],
    })),
    veDepartamentoInativo: false,
    modoUso: 'RED',
    ...resto,
  });
}

/** O token de uma sessão já aberta, trabalhando no RH. */
const NO_RH = {
  sub: 'u1', name: 'Ana', accessToken: 't', role: 'VIEWER', permissoesDaEmpresa: [], modoUso: 'GED',
  departamentoAtivo: RH, temDepartamentos: true, profileCheckedAt: NOW - 60_000,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('refreshProfile', () => {
  it.each([
    ['keep the departamento while the person has a perfil in it', [FIN, RH], RH],
    ['show its new name', [FIN, { ...RH, nome: 'Gestão de Pessoas' }], { id: RH.id, nome: 'Gestão de Pessoas' }],
    ['leave one that was inactivated or lost', [FIN, JUR], null],
    ['not enter by itself the only one left', [FIN], null],
    ['have none when there is none left', [], null],
  ])('should %s', async (_caso, departamentos, esperado) => {
    me(departamentos);

    const token = await refreshProfile(NO_RH);

    expect(sessionUserOf(token)).toMatchObject({
      departamentoAtivo: esperado,
      temDepartamentos: departamentos.length > 0,
      modoUso: 'RED',
    });
    expect(get).toHaveBeenCalledWith('/auth/me', expect.objectContaining({ token: 't' }));
  });

  it('should know, without a departamento to work in, that the person sees an inactive one', async () => {
    me([], { veDepartamentoInativo: true });
    const perfil = (await get('')) as MeResponseDto;
    const antes = sessionUserOf(NO_RH);

    expect(antes.veDepartamentoInativo).toBe(false);
    expect(sessionUserOf(await refreshProfile(NO_RH))).toMatchObject({ temDepartamentos: false, veDepartamentoInativo: true });
    expect(isSessionBehind({ ...sessionUserOf(await refreshProfile(NO_RH)), veDepartamentoInativo: false }, perfil)).toBe(true);
    expect(isSessionBehind(sessionUserOf(await refreshProfile(NO_RH)), perfil)).toBe(false);
  });

  it('should follow a perfil da empresa given or taken away since the login', async () => {
    me([RH], { role: 'ADMIN', permissoesDaEmpresa: ['TROCAR_MODO_USO'] });

    expect(sessionUserOf(await refreshProfile(NO_RH))).toMatchObject({
      role: 'ADMIN', permissoesDaEmpresa: ['TROCAR_MODO_USO'],
    });
  });

  // No login, o pedido é o último departamento usado no dispositivo.
  it.each([
    ['open it', [FIN, RH], RH],
    ['ask again when it is no longer available', [FIN, JUR], null],
    ['enter the only one there is', [FIN], FIN],
  ])('should, for the last departamento used, %s', async (_caso, departamentos, esperado) => {
    me(departamentos);
    expect(await refreshProfile({ sub: 'u1', accessToken: 't' }, RH.id)).toMatchObject({ departamentoAtivo: esperado });
  });

  it('should keep the choice and the profile when the API does not answer', async () => {
    get.mockRejectedValue(new Error('fora do ar'));

    const token = await refreshProfile(NO_RH);

    expect(token).toMatchObject({ departamentoAtivo: RH, temDepartamentos: true, modoUso: 'GED' });
    // Espera a próxima janela em vez de martelar a API a cada tela.
    expect(isProfileStale(token)).toBe(false);
  });

  it('should give up in a few seconds on an API that hangs', async () => {
    const prazo = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    get.mockImplementation((_path, options) =>
      options?.signal?.aborted ? Promise.reject(new Error('prazo')) : new Promise(() => {}),
    );

    const token = await refreshProfile(NO_RH);

    expect(prazo.mock.calls[0]?.[0]).toBeLessThanOrEqual(5_000);
    expect(token).toMatchObject({ departamentoAtivo: RH });
    expect(isProfileStale(token)).toBe(false);
    prazo.mockRestore();
  });
});

describe('ao deixar de poder trabalhar no departamento', () => {
  const perdido = (token: Parameters<typeof sessionUserOf>[0]) => sessionUserOf(token).departamentoPerdido;

  it.each([['with others left', [FIN, JUR]], ['with one left', [FIN]], ['with none left', []]])(
    'should remember which one it was until the person chooses another, %s',
    async (_caso, restantes) => {
      me(restantes);
      const token = await refreshProfile(NO_RH);
      expect(perdido(token)).toEqual(RH);
      expect(perdido(await refreshProfile(token))).toEqual(RH);

      if (restantes.length === 0) return;
      const escolhido = await updateSession(token, { selectedDepartmentId: FIN.id });
      expect(sessionUserOf(escolhido)).toMatchObject({ departamentoAtivo: FIN, departamentoPerdido: null });
    },
  );

  it('should forget it when the person may work there again', async () => {
    me([FIN, JUR]);
    const token = await refreshProfile(NO_RH);
    me([FIN, JUR, RH]);
    expect(sessionUserOf(await refreshProfile(token))).toMatchObject({ departamentoAtivo: null, departamentoPerdido: null });
  });

  it('should remember none while the person keeps the departamento, or has not chosen one yet', async () => {
    me([FIN, JUR]);
    expect(perdido(await refreshProfile({ ...NO_RH, departamentoAtivo: FIN }))).toBeNull();
    expect(perdido(await refreshProfile({ sub: 'u1', accessToken: 't' }))).toBeNull();
  });

  it.each([['others', [FIN, JUR]], ['one', [FIN]], ['none', []]])(
    'should ask the session to follow the change once, and no more, with %s left',
    async (_caso, restantes) => {
      me(restantes);
      const perfil = perfilCom(restantes, { modoUso: 'RED', permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'] });
      expect(isSessionBehind(sessionUserOf(NO_RH), perfil)).toBe(true);
      expect(isSessionBehind(sessionUserOf(await refreshProfile(NO_RH)), perfil)).toBe(false);
    },
  );
});

describe('updateSession', () => {
  it('should show the new name of the signed-in person and re-read the profile', async () => {
    me([FIN, RH]);
    expect(await updateSession(NO_RH, { name: 'Ana Souza' })).toMatchObject({
      name: 'Ana Souza', modoUso: 'RED', departamentoAtivo: RH,
    });
  });

  it.each([[{}], [null], [{ name: '' }], [{ name: 7 }]])('should keep the name for %j', async (pedido) => {
    me([FIN, RH]);
    expect(await updateSession(NO_RH, pedido)).toMatchObject({ name: 'Ana' });
  });

  it('should switch the departamento', async () => {
    me([FIN, RH]);
    expect(await updateSession(NO_RH, { selectedDepartmentId: FIN.id })).toMatchObject({
      name: 'Ana', departamentoAtivo: FIN,
    });
  });

  it.each([
    ['is not one of the person', () => me([FIN, RH]), JUR.id],
    ['cannot be confirmed with the API', () => get.mockRejectedValue(new Error('fora do ar')), FIN.id],
  ])('should stay in the current one when the requested %s', async (_caso, preparar, pedido) => {
    preparar();
    expect(await updateSession(NO_RH, { selectedDepartmentId: pedido })).toMatchObject({ departamentoAtivo: RH });
  });
});

describe('sessão aberta antes de o cookie guardar só o departamento escolhido', () => {
  const ANTIGA = {
    sub: 'u1', name: 'Ana', accessToken: 't', role: 'VIEWER', permissoesDaEmpresa: [], modoUso: 'GED',
    permissoes: ['DOCUMENTS_EDIT'], modulos: ['documentos'], departamentos: [FIN, RH], selectedDepartmentId: RH.id,
    profileCheckedAt: NOW,
  };
  const CAMPOS_ANTIGOS = ['departamentos', 'selectedDepartmentId', 'permissoes', 'modulos', 'viewMode'];

  it('should be read again at once, however recent', () => {
    expect(isProfileStale(ANTIGA)).toBe(true);
  });

  it.each([
    ['stay where the person was', [FIN, RH, JUR], RH],
    ['ask for a new choice when that one was lost', [FIN, JUR], null],
  ])('should %s', async (_caso, departamentos, esperado) => {
    me(departamentos);

    const token = await refreshProfile(ANTIGA);

    expect(token).toMatchObject({ name: 'Ana', departamentoAtivo: esperado, temDepartamentos: true });
    for (const campo of CAMPOS_ANTIGOS) expect(token).not.toHaveProperty(campo);
    expect(isProfileStale(token)).toBe(false);
  });

  it('should keep working where the person was when the API does not answer', async () => {
    get.mockRejectedValue(new Error('fora do ar'));

    const token = await refreshProfile(ANTIGA);

    expect(token).toMatchObject({ departamentoAtivo: RH, temDepartamentos: true });
    for (const campo of CAMPOS_ANTIGOS) expect(token).not.toHaveProperty(campo);
  });

  it('should send the old admin view, without a departamento, to the selection', async () => {
    me([FIN, RH]);
    const token = await refreshProfile({ ...ANTIGA, selectedDepartmentId: null, viewMode: 'admin' });
    expect(token).toMatchObject({ departamentoAtivo: null });
    expect(token).not.toHaveProperty('viewMode');
  });
});

it('should identify the signed-in person, so that the screens recognise them', () => {
  expect(sessionUserOf({ sub: 'u1', role: 'ADMIN' })).toMatchObject({
    id: 'u1', sub: 'u1', role: 'ADMIN', permissoesDaEmpresa: [], departamentoAtivo: null, temDepartamentos: false,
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

/**
 * O token inteiro vai no cookie, a cada requisição, e o Node recusa mais de 16 KB de cabeçalhos
 * (431): a pessoa não abre mais nenhuma tela. Nada nele pode crescer com o número de departamentos.
 */
it('should keep a token of the same size with 1 or 300 departamentos', async () => {
  const setor = (n: number) => ({ id: `dept-${n}`.padEnd(36, '0'), nome: `Setor de Atendimento Regional ${n}` });
  const tamanho = async (quantos: number) => {
    me(Array.from({ length: quantos }, (_, n) => setor(n)));
    const token = await refreshProfile({ sub: 'u1', accessToken: 't' }, setor(0).id);
    expect(token.departamentoAtivo).toEqual(setor(0));
    return JSON.stringify(token).length;
  };

  expect(await tamanho(300)).toBe(await tamanho(1));
});
