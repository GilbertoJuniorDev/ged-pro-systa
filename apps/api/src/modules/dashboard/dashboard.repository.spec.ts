import type { Repository } from 'typeorm';
import type { Arquivo, Department, Document, Dossie, User } from '@ged/database';
import { DashboardRepository } from './dashboard.repository';

// Query builder que registra as condições e devolve a contagem configurada.
function fakeQueryBuilder(total: number) {
  const condicoes: string[] = [];
  const parametros: Record<string, unknown>[] = [];
  const qb = {
    condicoes,
    parametros,
    where: jest.fn((sql: string, params?: Record<string, unknown>) => {
      condicoes.push(sql);
      if (params) parametros.push(params);
      return qb;
    }),
    andWhere: jest.fn((sql: string, params?: Record<string, unknown>) => {
      condicoes.push(sql);
      if (params) parametros.push(params);
      return qb;
    }),
    getCount: jest.fn().mockResolvedValue(total),
  };
  return qb;
}

describe('DashboardRepository.countPendentesClassificacao', () => {
  let documentos: ReturnType<typeof fakeQueryBuilder>;
  let dossies: ReturnType<typeof fakeQueryBuilder>;
  let repository: DashboardRepository;

  beforeEach(() => {
    documentos = fakeQueryBuilder(3);
    dossies = fakeQueryBuilder(2);
    const repo = <T extends object>(qb: ReturnType<typeof fakeQueryBuilder>) =>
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
    await expect(repository.countPendentesClassificacao(null)).resolves.toBe(5);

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
      userId: 'user-1',
      userDepartamentoIds: ['dept-1'],
    });

    expect(dossies.condicoes).toContain('dossie.departamento_id = ANY(:userDepartamentoIds)');
    expect(dossies.parametros).toContainEqual({ userDepartamentoIds: ['dept-1'] });
  });
});
