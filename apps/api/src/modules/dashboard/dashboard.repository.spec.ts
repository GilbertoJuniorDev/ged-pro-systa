import type { Repository } from 'typeorm';
import type { Arquivo, Department, Document, Dossie, User } from '@ged/database';
import { acessoDoToken } from '../../../test/fakes/acesso.fakes';
import { DashboardRepository } from './dashboard.repository';

interface FakeQueryBuilder {
  readonly condicoes: string[];
  readonly parametros: Record<string, unknown>[];
  leftJoin(): FakeQueryBuilder;
  andWhere(sql: string, params?: Record<string, unknown>): FakeQueryBuilder;
  getCount(): Promise<number>;
}

// Query builder que registra as condições e devolve a contagem configurada.
function fakeQueryBuilder(total: number): FakeQueryBuilder {
  const qb: FakeQueryBuilder = {
    condicoes: [],
    parametros: [],
    leftJoin: () => qb,
    andWhere: (sql, params) => {
      qb.condicoes.push(sql);
      if (params) qb.parametros.push(params);
      return qb;
    },
    getCount: () => Promise.resolve(total),
  };
  return qb;
}

const acesso = acessoDoToken({ sub: 'user-1', email: 'u@ged.local', role: 'VIEWER' }, ['dept-1']);
const deTodos = acessoDoToken({ sub: 'admin-1', email: 'a@ged.local', role: 'ADMIN' });

describe('DashboardRepository.countPendentesClassificacao', () => {
  let documentos: FakeQueryBuilder;
  let dossies: FakeQueryBuilder;
  let repository: DashboardRepository;

  beforeEach(() => {
    documentos = fakeQueryBuilder(3);
    dossies = fakeQueryBuilder(2);
    const repo = <T extends object>(qb: FakeQueryBuilder): Repository<T> =>
      ({ createQueryBuilder: jest.fn(() => qb) }) as unknown as Repository<T>;
    repository = new DashboardRepository(
      repo<Document>(documentos),
      repo<Arquivo>(fakeQueryBuilder(0)),
      repo<Department>(fakeQueryBuilder(0)),
      repo<User>(fakeQueryBuilder(0)),
      repo<Dossie>(dossies),
    );
  });

  it('should count the fila Classificar documentos: Dossiês and Documentos avulsos without Classe', async () => {
    await expect(repository.countPendentesClassificacao({ acesso: deTodos, accessScope: null })).resolves.toBe(5);

    expect(documentos.condicoes).toEqual(
      expect.arrayContaining([
        'document.excluido_em IS NULL',
        'document.dossie_id IS NULL',
        'document.classe_id IS NULL',
      ]),
    );
    // Documento dentro de Dossiê conta pelo Dossiê, não por si.
    expect(documentos.condicoes).not.toContain('document.temporalidade_id IS NULL');
    expect(dossies.condicoes).toEqual(['dossie.classe_id IS NULL']);
  });

  it('should scope the Dossiês to the user departamentos, like the fila', async () => {
    await repository.countPendentesClassificacao({
      acesso,
      accessScope: null,
    });

    expect(dossies.condicoes).toContain('dossie.departamento_id = ANY(:allowedDepartamentoIds)');
    expect(dossies.parametros).toContainEqual({ allowedDepartamentoIds: ['dept-1'] });
  });
});
