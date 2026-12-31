import type { DataSource } from 'typeorm';
import {
  Ato,
  ListagemEliminacao,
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
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { DepartmentsRepository } from '@/modules/departments/departments.repository';
import { DepartmentsService } from '@/modules/departments/departments.service';
import { AtualizarDepartamentoUseCase } from '@/modules/departments/use-cases/atualizar-departamento.use-case';
import { RemoverDepartamentoUseCase } from '@/modules/departments/use-cases/remover-departamento.use-case';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ClassesRepository } from '@/modules/classes/classes.repository';
import { ClassificarEmLoteUseCase } from '@/modules/classificar-documentos/use-cases/classificar-em-lote.use-case';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { lerAcesso } from '@/modules/acesso/acesso';
import { exigirDestinos } from '@/modules/acesso/departamento-de-destino';
import { tornarSuperAdmin } from './super-admin';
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
    ['uma Guia de Transferência', 'ATOS', (departamentoId) =>
      dataSource.manager.save(Ato, {
        tipo: 'TRANSFERENCIA', ano: 2098, sequencia: ++sequencia, departamentoId, departamentoNome: 'D',
        registradoPorNome: 'P', registradoEm: new Date(),
      })],
    ['uma Listagem de eliminação', 'ATOS', (departamentoId) =>
      dataSource.manager.save(ListagemEliminacao, {
        ano: 2098, sequencia: ++sequencia, status: 'CANCELADA', departamentoId, departamentoNome: 'D',
        montadaPorNome: 'P', montadaEm: new Date(),
      })],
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

    it.each([
      ['nome', 'Já existe um departamento com este nome'],
      ['sigla', 'Já existe um departamento com esta sigla'],
    ] as const)('should refuse the same %s, on creating and on changing, as when one comes after the other', async (campo, mensagem) => {
      const departamentos = new DepartmentsService(
        new DepartmentsRepository(dataSource.getRepository(Department)),
        new ContaAtualService(dataSource),
        atualizar,
        remover,
        dataSource,
      );
      const alterado = await novoDepartamento();
      for (const gravar of [
        (dados: { nome: string; sigla: string }) => departamentos.create(dados),
        (dados: { nome: string; sigla: string }) => departamentos.update(alterado.id, dados),
      ]) {
        sequencia += 2;
        const outro = { nome: `Outro ${sequencia}`, sigla: `X${sequencia}` };
        const pedido = { nome: `Pedido ${sequencia}`, sigla: `Y${sequencia}`, [campo]: outro[campo] };

        await expect(durante((manager) => manager.save(Department, outro), () => gravar(pedido))).rejects.toMatchObject({
          status: 409,
          message: mensagem,
        });
      }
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

    type Pedido = () => Promise<unknown>;
    const adicional = (departamentoId: string) => [{ departamentoId, tipo: TIPO_DE_ACESSO.LEITURA }];

    /** Tudo o que põe algo num departamento, pela gravação de produção; o que vem antes dela já foi conferido. */
    const DESTINOS: ReadonlyArray<readonly [string, (departamentoId: string) => Promise<Pedido>]> = [
      ['um Dossiê novo', async (departamentoId) => () =>
        new DossiesRepository(dataSource.getRepository(Dossie), dataSource.getRepository(Document)).create({
          nome: 'Pasta', departamentoId, nivelAcesso: NIVEL_ACESSO.RESTRITO,
        })],
      ['um Arquivo novo', async (departamentoId) => () => criarArquivo.execute(dadosDoArquivo(departamentoId))],
      ['um Arquivo novo, compartilhado', async (departamentoId) => {
        const { id: dono } = await novoDepartamento();
        return () => criarArquivo.execute({ ...dadosDoArquivo(dono), departamentosAdicionais: adicional(departamentoId) });
      }],
      ['um Arquivo compartilhado', async (departamentoId) => {
        const { id } = await criarArquivo.execute(dadosDoArquivo((await novoDepartamento()).id));
        const arquivos = new ArquivosRepository(
          dataSource.getRepository(Arquivo), dataSource.getRepository(ArquivoDepartment),
          dataSource.getRepository(Dossie), dataSource.getRepository(Document), dataSource.getRepository(User),
        );
        return () => arquivos.syncAdicionais(id, adicional(departamentoId));
      }],
      ['um Documento compartilhado', async (departamentoId) => {
        const { id: documentId } = await documento({ departamentoId: null });
        return () => dataSource.transaction((manager) =>
          new ApplyDocumentConfidentialityUseCase().execute({
            documentId, departamentoId: null, nivelAtual: NIVEL_ACESSO.RESTRITO, requestedNivelAcesso: undefined,
            requestedAdicionais: adicional(departamentoId), requestedAccessUserIds: undefined,
            actingUser: { sub: 'u', email: 'u@teste.local', superAdmin: false },
          }, manager));
      }],
      ['um Documento que recebe Classe e departamento', async (departamentoId) => {
        const [{ id }, { id: classeId }] = [await documento({ departamentoId: null }), await classe()];
        return () => new ClassificarEmLoteUseCase(dataSource).execute({
          dossies: [], documentos: [{ id, departamentoId: null, classeId, temporalidadeId: null, recebeDepartamentoId: departamentoId }],
        });
      }],
      ['uma Classe nova, restrita a ele', async (departamentoId) => () => {
        sequencia += 1;
        return new ClassesRepository(dataSource.getRepository(Classe)).create({
          codigo: `8${sequencia}`, nome: 'Restrita', departamentoIds: [departamentoId],
        });
      }],
      ['uma Classe que passa a ser restrita a ele', async (departamentoId) => {
        const { id } = await classe();
        return () => new ClassesRepository(dataSource.getRepository(Classe)).update(id, { departamentoIds: [departamentoId] });
      }],
      ['um perfil', async (departamentoId) => {
        const [alvo, { id: autorId }] = [await pessoa(true), await pessoa(true)];
        await tornarSuperAdmin(dataSource, autorId);
        return () => dataSource.transaction(async (manager) => {
          const autor = await lerAcesso(manager, autorId);
          if (!autor) throw new Error('sem autor');
          return new DarPerfisService().aplicar(manager, autor, await manager.findOneByOrFail(User, { id: alvo.id }), {
            departamentos: [{ departamentoId, perfilId: PERFIL_PRONTO.CONSULTA }],
          });
        });
      }],
    ];
    const semODepartamento = async (id: string) => {
      const { departments, ...resto } = await retrato();
      return { ...resto, departments: departments?.filter((linha) => !linha.includes(id)) };
    };

    it.each(DESTINOS)('should refuse %s in a departamento being inactivated, writing nothing', async (_caso, preparar) => {
      const { id } = await novoDepartamento();
      const pedir = await preparar(id);
      const antes = await semODepartamento(id);

      await expect(durante((manager) => manager.update(Department, id, { isActive: false }), pedir)).rejects.toMatchObject({
        status: 400, message: expect.stringContaining('está inativo'),
      });

      expect(await semODepartamento(id)).toEqual(antes);
    });

    it.each(DESTINOS)('should refuse %s in a departamento being removed, writing nothing', async (_caso, preparar) => {
      const { id } = await novoDepartamento();
      const pedir = await preparar(id);
      const antes = await semODepartamento(id);

      await expect(durante((manager) => manager.delete(Department, id), pedir)).rejects.toMatchObject({
        status: 400, message: 'Departamento não encontrado',
      });

      expect(await semODepartamento(id)).toEqual(antes);
    });

    it('should not restore from the Lixeira into a departamento being inactivated', async () => {
      const { id: departamentoId } = await novoDepartamento();
      const { id } = await documento({ departamentoId, excluidoEm: new Date(), motivoExclusao: 'Teste' });
      const lixeira = new DocumentsRepository(dataSource.getRepository(Document));

      await expect(
        durante((manager) => manager.update(Department, departamentoId, { isActive: false }), () => lixeira.restaurarDaLixeira(id)),
      ).rejects.toMatchObject({ status: 400 });

      expect((await dataSource.manager.findOneByOrFail(Document, { id })).excluidoEm).not.toBeNull();
    });

    it('should make the inactivation wait for what is entering', async () => {
      const { id } = await novoDepartamento();

      await durante(
        (manager) => exigirDestinos(manager, [id]),
        () => atualizar.execute(id, { isActive: false }),
      );

      expect((await dataSource.manager.findOneByOrFail(Department, { id })).isActive).toBe(false);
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
