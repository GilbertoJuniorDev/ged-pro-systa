import type { DataSource } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Classe,
  ClasseDepartment,
  Department,
  Document,
  DocumentAccessDepartment,
  Dossie,
  NIVEL_ACESSO,
  ORIGEM_DOCUMENTO,
  SUPORTE_ARQUIVO,
  User,
  UserDepartment,
} from '@ged/database';
import { PERFIL_PRONTO, TIPO_DE_ACESSO, type UsoDoDepartamento } from '@ged/types';
import { CreateArquivoUseCase } from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import { AtualizarDepartamentoUseCase } from '@/modules/departments/use-cases/atualizar-departamento.use-case';
import { RemoverDepartamentoUseCase } from '@/modules/departments/use-cases/remover-departamento.use-case';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Remover um departamento e mudar a sigla (spec #79, ticket #92), contra Postgres real, num banco próprio,
// também com o que se grava no mesmo instante.

describe('Regras do departamento (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let remover: RemoverDepartamentoUseCase;
  let atualizar: AtualizarDepartamentoUseCase;
  let criarArquivo: CreateArquivoUseCase;
  let sequencia = 0;

  beforeAll(async () => {
    banco = await createEmptyDatabase('regras_departamento');
    await banco.migrar();
    ({ dataSource } = banco);
    remover = new RemoverDepartamentoUseCase(dataSource);
    atualizar = new AtualizarDepartamentoUseCase(dataSource);
    criarArquivo = new CreateArquivoUseCase(dataSource);
  });

  afterAll(() => banco?.destroy());

  const novoDepartamento = () => {
    sequencia += 1;
    return dataSource.manager.save(Department, { nome: `Departamento ${sequencia}`, sigla: `D${sequencia}` });
  };

  const dadosDoArquivo = (departamentoId: string) => ({
    nome: 'Caixa',
    enderecamentoId: null,
    suporte: SUPORTE_ARQUIVO.FISICO,
    responsavelId: null,
    dataAbertura: '2026-01-01',
    departamentoId,
    departamentosAdicionais: [],
  });

  const documento = (campos: Partial<Document>) => {
    sequencia += 1;
    return dataSource.manager.save(Document, {
      nome: `Documento ${sequencia}`,
      origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      dataDocumento: new Date(),
      faseDesde: new Date(),
      numeroProtocolo: `2098/${String(sequencia).padStart(6, '0')}`,
      arquivoNome: 'teste.pdf',
      arquivoChave: `documentos/teste-${sequencia}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 10,
      ...campos,
    });
  };

  const pessoa = (ativa: boolean) => {
    sequencia += 1;
    return dataSource.manager.save(User, {
      name: 'P',
      email: `p${sequencia}@teste.local`,
      passwordHash: 'x',
      isActive: ativa,
    });
  };

  const classe = () => {
    sequencia += 1;
    return dataSource.manager.save(Classe, { codigo: `9${sequencia}`, nome: 'Restrita' });
  };

  /** Todas as linhas de todas as tabelas, para provar o que uma remoção mudou. */
  async function retrato(): Promise<Record<string, string[]>> {
    const tabelas = await dataSource.query<{ nome: string }[]>(
      `SELECT tablename AS nome FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    const linhas = await Promise.all(
      tabelas.map(async ({ nome }) => {
        const todas = await dataSource.query<{ linha: string }[]>(
          `SELECT row_to_json(t)::text AS linha FROM "${nome}" t`,
        );
        return [nome, todas.map(({ linha }) => linha).sort()] as const;
      }),
    );
    return Object.fromEntries(linhas);
  }

  const USOS: ReadonlyArray<readonly [string, UsoDoDepartamento, (departamentoId: string) => Promise<unknown>]> = [
    ['uma pessoa com perfil', 'PESSOAS', async (departamentoId) =>
      dataSource.manager.save(UserDepartment, { usuarioId: (await pessoa(true)).id, departamentoId, perfilId: PERFIL_PRONTO.CONSULTA })],
    ['uma pessoa desativada com perfil', 'PESSOAS', async (departamentoId) =>
      dataSource.manager.save(UserDepartment, { usuarioId: (await pessoa(false)).id, departamentoId, perfilId: PERFIL_PRONTO.CONSULTA })],
    ['uma pessoa com Convite pendente', 'PESSOAS', async (departamentoId) => {
      const { id } = await pessoa(true);
      await dataSource.manager.update(User, { id }, { passwordHash: null, convitePendente: true });
      return dataSource.manager.save(UserDepartment, { usuarioId: id, departamentoId, perfilId: PERFIL_PRONTO.CONSULTA });
    }],
    ['um Arquivo', 'ARQUIVOS', (departamentoId) => criarArquivo.execute(dadosDoArquivo(departamentoId))],
    ['um Dossiê', 'DOSSIES', (departamentoId) => dataSource.manager.save(Dossie, { nome: 'Pasta', departamentoId })],
    ['um Documento', 'DOCUMENTOS', (departamentoId) => documento({ departamentoId })],
    ['um Documento na Lixeira', 'DOCUMENTOS', (departamentoId) =>
      documento({ departamentoId, excluidoEm: new Date(), motivoExclusao: 'Teste' })],
    ['um Documento compartilhado', 'COMPARTILHAMENTOS', async (departamentoId) =>
      dataSource.manager.save(DocumentAccessDepartment, {
        documentId: (await documento({ departamentoId: null })).id, departamentoId, tipo: TIPO_DE_ACESSO.LEITURA,
      })],
    ['um Arquivo compartilhado', 'COMPARTILHAMENTOS', async (departamentoId) => {
      const arquivo = await criarArquivo.execute(dadosDoArquivo((await novoDepartamento()).id));
      return dataSource.manager.save(ArquivoDepartment, { arquivoId: arquivo.id, departamentoId, tipo: TIPO_DE_ACESSO.EDICAO });
    }],
    ['uma Classe restrita só a ele', 'CLASSES', async (departamentoId) =>
      dataSource.manager.save(ClasseDepartment, { classeId: (await classe()).id, departamentoId })],
  ];

  it.each(USOS)('should refuse to remove it while there is %s, changing no row', async (_caso, uso, usar) => {
    const { id } = await novoDepartamento();
    await usar(id);
    const antes = await retrato();

    await expect(remover.execute(id)).rejects.toMatchObject({ response: { details: { usos: [uso] } } });

    expect(await retrato()).toEqual(antes);
  });

  // O banco protege também de quem passe por fora da regra.
  it.each(USOS)('should be refused by the database itself while there is %s', async (_caso, _uso, usar) => {
    const { id } = await novoDepartamento();
    await usar(id);
    const antes = await retrato();

    await expect(dataSource.manager.delete(Department, id)).rejects.toMatchObject({ driverError: { code: '23503' } });

    expect(await retrato()).toEqual(antes);
  });

  it('should remove one that nothing uses, changing no other row', async () => {
    const { id } = await novoDepartamento();
    await novoDepartamento();
    const antes = await retrato();

    await remover.execute(id);

    const depois = await retrato();
    expect(depois).toEqual({ ...antes, departments: (antes.departments ?? []).filter((linha) => !linha.includes(id)) });
    expect(depois.departments).toHaveLength((antes.departments ?? []).length - 1);
  });

  it('should keep in the Lixeira what an inactive departamento holds, however old', async () => {
    const [{ id: inativo }, { id: ativo }] = [await novoDepartamento(), await novoDepartamento()];
    const antigo = { excluidoEm: new Date('2020-01-01'), motivoExclusao: 'Teste' };
    const guardado = await documento({ departamentoId: inativo, ...antigo });
    const comum = await documento({ departamentoId: ativo, ...antigo });
    const avulso = await documento({ departamentoId: null, ...antigo });
    await dataSource.manager.update(Department, inativo, { isActive: false });
    const lixeira = new DocumentsRepository(dataSource.getRepository(Document));

    const ids = (await lixeira.findExpiradosNaLixeira(new Date('2021-01-01'))).map(({ id }) => id);

    expect(ids.sort()).toEqual([comum.id, avulso.id].sort());
    expect(ids).not.toContain(guardado.id);
    await dataSource.manager.delete(Document, [guardado.id, comum.id, avulso.id]);
  });

  describe('com pedidos simultâneos', () => {
    /** Uma gravação que ainda não terminou quando `acao` começa. */
    async function durante<T>(gravar: (manager: DataSource['manager']) => Promise<unknown>, acao: () => Promise<T>): Promise<T> {
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.startTransaction();
      try {
        await gravar(queryRunner.manager);
        let terminou = false;
        const resultado = acao().finally(() => {
          terminou = true;
        });
        resultado.catch(() => undefined);
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(terminou).toBe(false);
        await queryRunner.commitTransaction();
        return await resultado;
      } finally {
        await queryRunner.release();
      }
    }

    it('should wait for what is being created in it, and then refuse to remove it', async () => {
      const { id } = await novoDepartamento();

      const remocao = durante(
        (manager) => manager.save(Dossie, { nome: 'Pasta', departamentoId: id }),
        () => remover.execute(id),
      );

      await expect(remocao).rejects.toMatchObject({ response: { details: { usos: ['DOSSIES'] } } });
      expect(await dataSource.manager.existsBy(Department, { id })).toBe(true);
    });

    it('should never leave an orphan, whoever comes first', async () => {
      const outros: ReadonlyArray<(departamentoId: string) => Promise<unknown>> = [
        (departamentoId) => criarArquivo.execute(dadosDoArquivo(departamentoId)),
        (departamentoId) => dataSource.manager.save(Dossie, { nome: 'Pasta', departamentoId }),
        (departamentoId) => documento({ departamentoId }),
        async (departamentoId) =>
          dataSource.manager.save(ClasseDepartment, { classeId: (await classe()).id, departamentoId }),
      ];
      for (let volta = 0; volta < 24; volta += 1) {
        const { id } = await novoDepartamento();
        const [remocao, gravacao] = await Promise.allSettled([
          remover.execute(id),
          outros[volta % outros.length]?.(id),
        ]);

        // Um dos dois é recusado: ou o departamento fica com o que recebeu, ou sai sem nada dentro.
        expect([remocao.status, gravacao.status].sort()).toEqual(['fulfilled', 'rejected']);
        expect(await dataSource.manager.existsBy(Department, { id })).toBe(remocao.status === 'rejected');
      }
    });

    it('should wait for the first Arquivo being created, and then refuse the new sigla', async () => {
      const { id, sigla } = await novoDepartamento();

      const mudanca = durante(
        async (manager) => {
          await manager.findOne(Department, { where: { id }, lock: { mode: 'pessimistic_read' } });
          await manager.save(Arquivo, {
            codigo: `${sigla}-2026-001`, ano: 2026, sequencia: 1, nome: 'Caixa', departamentoId: id,
          });
        },
        () => atualizar.execute(id, { sigla: `${sigla}X` }),
      );

      await expect(mudanca).rejects.toMatchObject({ status: 409 });
      expect((await dataSource.manager.findOneByOrFail(Department, { id })).sigla).toBe(sigla);
    });

    it('should never leave an Arquivo with the old sigla of a departamento whose sigla changed', async () => {
      for (let volta = 0; volta < 20; volta += 1) {
        const { id, sigla } = await novoDepartamento();
        const nova = `${sigla}X`;
        const [mudanca, criacao] = await Promise.allSettled([
          atualizar.execute(id, { sigla: nova }),
          criarArquivo.execute(dadosDoArquivo(id)),
        ]);

        expect(criacao.status).toBe('fulfilled');
        const departamento = await dataSource.manager.findOneByOrFail(Department, { id });
        const [arquivo] = await dataSource.manager.findBy(Arquivo, { departamentoId: id });
        expect(departamento.sigla).toBe(mudanca.status === 'fulfilled' ? nova : sigla);
        expect(arquivo?.codigo).toMatch(new RegExp(`^${departamento.sigla}-\\d{4}-001$`));
      }
    });
  });
});
