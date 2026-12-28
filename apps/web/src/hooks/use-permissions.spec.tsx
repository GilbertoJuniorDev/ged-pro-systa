import { renderHook } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { MeResponseDto } from '@ged/types';
import { comPerfil, perfilCom } from '../../test/perfil';
import { usePermissions } from './use-permissions';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

/** Gestor no Financeiro, só consulta no RH. */
const PERFIL = perfilCom([
  { ...FIN, permissoes: ['VISUALIZAR', 'PROTOCOLAR', 'EXCLUIR'] },
  { ...RH, permissoes: ['VISUALIZAR'] },
]);

function permissoesDe(user: Record<string, unknown> | null, perfil?: MeResponseDto) {
  (useSession as jest.Mock).mockReturnValue({ data: user && { user } });
  return renderHook(() => usePermissions(), perfil && comPerfil(perfil)).result.current;
}

describe('temNoDepartamento', () => {
  it('should follow the perfil in the active departamento, and change with it', () => {
    const noFin = permissoesDe({ departamentoAtivo: FIN }, PERFIL);
    expect(noFin.temNoDepartamento('PROTOCOLAR')).toBe(true);
    expect(noFin.temNoDepartamento('CLASSIFICAR')).toBe(false);

    const noRh = permissoesDe({ departamentoAtivo: RH }, PERFIL);
    expect(noRh.temNoDepartamento('VISUALIZAR')).toBe(true);
    expect(noRh.temNoDepartamento('PROTOCOLAR')).toBe(false);
  });

  it.each<[string, Record<string, unknown> | null, MeResponseDto | undefined]>([
    ['without a session', null, PERFIL],
    ['without an active departamento', { role: 'ADMIN', departamentoAtivo: null }, PERFIL],
    ['while the perfil is not known', { role: 'ADMIN', departamentoAtivo: FIN }, undefined],
    ['in a departamento that the person no longer has', { role: 'ADMIN', departamentoAtivo: { id: 'x', nome: 'X' } }, PERFIL],
  ])('should allow nothing %s, whatever the papel', (_caso, user, perfil) => {
    expect(permissoesDe(user, perfil).temNoDepartamento('VISUALIZAR')).toBe(false);
  });
});

it('should follow the perfil da empresa, and not the papel, in temNaEmpresa', () => {
  const tem = (user: Record<string, unknown>) => permissoesDe(user).temNaEmpresa('GERENCIAR_DEPARTAMENTOS');

  expect(tem({ role: 'VIEWER', permissoesDaEmpresa: ['GERENCIAR_DEPARTAMENTOS'] })).toBe(true);
  expect(tem({ role: 'ADMIN', permissoesDaEmpresa: ['EDITAR_CONFIGURACOES'] })).toBe(false);
  expect(tem({ role: 'ADMIN' })).toBe(false);
  expect(tem({ role: 'SUPER_ADMIN' })).toBe(true);
});
