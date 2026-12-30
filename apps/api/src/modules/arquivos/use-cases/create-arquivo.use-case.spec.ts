import { CreateArquivoUseCase } from './create-arquivo.use-case';

function makeDataSource(options: { sigla: string; maxSequencia: number | null }) {
  const queryBuilder = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawOne: jest.fn().mockResolvedValue({ max: options.maxSequencia }),
  };
  const manager = {
    findOne: jest.fn().mockResolvedValue({ id: 'dep-1', nome: 'Financeiro', sigla: options.sigla, isActive: true }),
    query: jest.fn().mockResolvedValue(undefined),
    createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    create: jest.fn((_entity: unknown, data: object) => data),
    save: jest.fn((_entity: unknown, data: object) => Promise.resolve({ id: 'arq-1', ...data })),
  };
  return {
    manager: {
      findBy: jest.fn().mockResolvedValue([]),
    },
    transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
  };
}

describe('CreateArquivoUseCase', () => {
  const ano = new Date().getFullYear();
  const camposNovos = {
    enderecamentoId: null,
    suporte: 'FISICO',
    responsavelId: null,
    dataAbertura: '2026-01-01',
    departamentosAdicionais: [],
  } as const;

  it('should generate the código with the sigla do departamento dono', async () => {
    const dataSource = makeDataSource({ sigla: 'FIN', maxSequencia: null });
    const useCase = new CreateArquivoUseCase(dataSource as never);

    const arquivo = await useCase.execute({ ...camposNovos, nome: 'Caixa 1', departamentoId: 'dep-1' });

    expect(arquivo.codigo).toBe(`FIN-${ano}-001`);
    expect(arquivo.sequencia).toBe(1);
  });

  it('should continue the sequência of the departamento/ano', async () => {
    const dataSource = makeDataSource({ sigla: 'RH', maxSequencia: 41 });
    const useCase = new CreateArquivoUseCase(dataSource as never);

    const arquivo = await useCase.execute({ ...camposNovos, nome: 'Caixa 42', departamentoId: 'dep-1' });

    expect(arquivo.codigo).toBe(`RH-${ano}-042`);
  });
});
