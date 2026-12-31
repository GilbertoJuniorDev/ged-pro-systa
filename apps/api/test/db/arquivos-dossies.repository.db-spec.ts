import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Classe,
  Department,
  Document,
  Dossie,
  Enderecamento,
  User,
  UserDepartment,
} from '@ged/database';
import { PERFIL_PRONTO, type JwtPayload } from '@ged/types';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ArquivosService, type ArquivoListFilter } from '@/modules/arquivos/arquivos.service';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import type { DossieQueryFilter } from '@/modules/dossies/interfaces/dossie-repository.interface';
import { EnderecamentoRepository } from '@/modules/enderecamento/enderecamento.repository';
import { EnderecamentoService } from '@/modules/enderecamento/enderecamento.service';
import { acessoDoToken } from '../fakes/acesso.fakes';
import { tornarSuperAdmin } from './super-admin';
import { createTestDataSource } from './test-database';

// A lista, o total e cada indicador, pelo serviço e contra Postgres real, para cada papel: o
// número de um indicador é sempre o total da lista que ele abre. Cada teste é revertido.
describe('Arquivos e Dossiês (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let arquivos: ArquivosService;
  let dossies: DossiesService;
  let fin: string;
  let rh: string;
  let predio: string;
  let classeId: string;
  let doFin: string;
  let doRhLiberado: string;
  let doRh: string;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });
  afterAll(async () => {
    await dataSource?.destroy();
  });

  const ID = {
    super: '00000000-0000-4000-8000-000000000001',
    admin: '00000000-0000-4000-8000-000000000002',
    'do-fin': '00000000-0000-4000-8000-000000000003',
    'do-rh': '00000000-0000-4000-8000-000000000004',
    sem: '00000000-0000-4000-8000-000000000005',
  } as const;
  const usuario = (quem: keyof typeof ID): JwtPayload => ({ sub: ID[quem], email: 'x@teste.local', superAdmin: quem === 'super' });
  const PESSOAS = [
    ['Super Admin', () => usuario('super')],
    ['Administrador', () => usuario('admin')],
    ['usuário do departamento', () => usuario('do-fin')],
    ['usuário de outro departamento', () => usuario('do-rh')],
    ['usuário sem departamento', () => usuario('sem')],
  ] as const;

  let sequencia = 0;
  async function arquivo(nome: string, departamentoId: string, campos: Partial<Arquivo> = {}): Promise<string> {
    sequencia += 1;
    const { id } = await manager.save(Arquivo, {
      nome,
      codigo: `TST-2026-${sequencia}`,
      ano: 2026,
      sequencia: 9000 + sequencia,
      dataAbertura: '2026-01-02',
      departamentoId,
      ...campos,
    });
    return id;
  }
  const dossie = async (nome: string, departamentoId: string, campos: Partial<Dossie> = {}): Promise<string> =>
    (await manager.save(Dossie, { nome, departamentoId, dataAbertura: new Date(2026, 0, 2), ...campos })).id;

  beforeEach(async () => {
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    ({ manager } = queryRunner);
    sequencia = 0;

    fin = (await manager.save(Department, { nome: 'Financeiro de teste', sigla: 'TSTFIN' })).id;
    rh = (await manager.save(Department, { nome: 'RH de teste', sigla: 'TSTRH' })).id;
    predio = (
      await manager.save(Enderecamento, { nivel: 'PREDIO', nome: 'Sede T', nomeNormalizado: 'sede t', paiId: null })
    ).id;
    const caixa = await manager.save(Enderecamento, {
      nivel: 'CAIXA', nome: 'Caixa T', nomeNormalizado: 'caixa t', paiId: predio,
    });
    classeId = (await manager.save(Classe, { codigo: '999.1', nome: 'Classe de teste' })).id;

    doFin = await arquivo('Contratos', fin, { enderecamentoId: caixa.id });
    await arquivo('Contratos antigos', fin, { status: 'ENCERRADO', ano: 2024, nivelAcesso: 'PUBLICO' });
    await arquivo('Sindicâncias', fin, { status: 'ENCERRADO', nivelAcesso: 'SIGILOSO', suporte: 'DIGITAL' });
    doRhLiberado = await arquivo('Admissões', rh, { nivelAcesso: 'PUBLICO' });
    await manager.save(ArquivoDepartment, { arquivoId: doRhLiberado, departamentoId: fin });
    doRh = await arquivo('Folha', rh);

    await dossie('Contrato 1', fin, { arquivoId: doFin, classeId });
    await dossie('Contrato 2', fin, { arquivoId: doFin, status: 'ENCERRADO' });
    await dossie('Avulso', fin);
    await dossie('Admissão 1', rh, { arquivoId: doRhLiberado });
    await dossie('Admissão 2', rh, { arquivoId: doRhLiberado, status: 'ENCERRADO' });

    const departamentos: Record<string, string[]> = { [ID['do-fin']]: [fin], [ID['do-rh']]: [rh] };
    const conta = {
      acesso: (quem: JwtPayload) => Promise.resolve(acessoDoToken(quem, quem.sub === ID.admin ? 'TODOS' : (departamentos[quem.sub] ?? []))),
    } as never;
    // Só o que lista, indicadores e remoção usam; as demais dependências não participam.
    const naoUsado = {} as never;
    const repo = <T extends object>(entidade: new () => T) => manager.getRepository(entidade);
    arquivos = new ArquivosService(
      new ArquivosRepository(
        repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
      ),
      naoUsado, naoUsado, naoUsado, naoUsado,
      new EnderecamentoService(new EnderecamentoRepository(repo(Enderecamento), repo(Arquivo))),
      conta,
    );
    dossies = new DossiesService(
      new DossiesRepository(repo(Dossie), repo(Document)),
      naoUsado, naoUsado, naoUsado, naoUsado, naoUsado, conta,
    );
  });

  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  describe('Indicadores de Arquivos', () => {
    // total/abertos/encerrados/confidenciais de: sem departamento, FIN ativo, RH ativo.
    const ESPERADO: Record<string, readonly [string, string, string]> = {
      'Super Admin': ['5/3/2/3', '4/2/2/2', '2/2/0/1'],
      Administrador: ['5/3/2/3', '4/2/2/2', '2/2/0/1'],
      // O do RH liberado ao Financeiro é dos dois: filtrar por um deles só reduz o que cada pessoa já vê.
      'usuário do departamento': ['4/2/2/2', '4/2/2/2', '1/1/0/0'],
      'usuário de outro departamento': ['2/2/0/1', '1/1/0/0', '2/2/0/1'],
      'usuário sem departamento': ['0/0/0/0', '0/0/0/0', '0/0/0/0'],
    };

    it.each(PESSOAS)('should match the lists each indicator opens, for %s', async (nome, quem) => {
      const filtros = (): readonly ArquivoListFilter[] => [
        {},
        { search: 'contrat' },
        { status: 'ABERTO' },
        { status: 'ENCERRADO', nivelAcesso: ['SIGILOSO'] },
        { ano: 2024 },
        { enderecamentoId: predio },
        { nivelAcesso: ['RESTRITO', 'SIGILOSO'] },
      ];
      for (const [indice, departamentoId] of [undefined, fin, rh].entries()) {
        // Outros testes não deixam linhas, mas o banco pode ter as suas: fica nas deste teste.
        const base: ArquivoListFilter = departamentoId ? { departamentoId } : {};
        const geral = await arquivos.indicadores(base, quem());
        expect([geral.total, geral.abertos, geral.encerrados, geral.confidenciais].join('/')).toBe(
          ESPERADO[nome]?.[indice],
        );
        for (const extra of filtros()) {
          const filtro = { ...base, ...extra };
          const totalDaLista = async (troca: ArquivoListFilter): Promise<number> => {
            const { total, data } = await arquivos.findAll({ ...filtro, ...troca, limit: 100 }, quem());
            expect(data).toHaveLength(total);
            return total;
          };
          expect({ extra, ...(await arquivos.indicadores(filtro, quem())) }).toEqual({
            extra,
            total: await totalDaLista({ status: undefined }),
            abertos: await totalDaLista({ status: 'ABERTO' }),
            encerrados: await totalDaLista({ status: 'ENCERRADO' }),
            confidenciais: await totalDaLista({ nivelAcesso: ['RESTRITO', 'SIGILOSO'] }),
          });
          const pagina2 = await arquivos.findAll({ ...filtro, page: 2, limit: 1 }, quem());
          expect(pagina2.total).toBe(await totalDaLista({}));
        }
      }
    });

    it('should name the owner departamento of an Arquivo shared with the user', async () => {
      const { data } = await arquivos.findAll({ departamentoId: fin, search: 'Admiss' }, usuario('do-fin'));
      expect(data.map((a) => a.departamento.nome)).toEqual(['RH de teste']);
      expect((await arquivos.findOne(doRhLiberado, usuario('do-fin'))).departamento.nome).toBe('RH de teste');
    });
  });

  describe('Dossiês de um Arquivo', () => {
    it('should count only the Dossiês the user can open, but tell that others exist', async () => {
      const contagem = async (quem: JwtPayload) => {
        const mapa = await arquivos.countDossiesByArquivo([doFin, doRhLiberado, doRh], quem);
        return [doFin, doRhLiberado, doRh].map((id) => mapa.get(id));
      };

      expect(await contagem(usuario('admin'))).toEqual([
        { visiveis: 2, temDossies: true },
        { visiveis: 2, temDossies: true },
        undefined,
      ]);
      // O Arquivo do RH foi liberado ao Financeiro; os Dossiês dele, não.
      expect(await contagem(usuario('do-fin'))).toEqual([
        { visiveis: 2, temDossies: true },
        { visiveis: 0, temDossies: true },
        undefined,
      ]);
    });

    it('should match the list of the Departamento ativo, when one is given', async () => {
      for (const [, quem] of PESSOAS) {
        for (const departamentoId of [fin, rh]) {
          const ids = [doFin, doRhLiberado, doRh];
          const mapa = await arquivos.countDossiesByArquivo(ids, quem(), departamentoId);
          for (const arquivoId of ids) {
            const { total } = await dossies.findAll({ arquivoId, departamentoId }, quem());
            expect(mapa.get(arquivoId)?.visiveis ?? 0).toBe(total);
          }
          // Remover depende de haver algum Dossiê, de qualquer departamento.
          expect(ids.map((id) => mapa.get(id)?.temDossies ?? false)).toEqual([true, true, false]);
        }
      }
      const admin = usuario('admin');
      expect((await arquivos.countDossiesByArquivo([doRhLiberado], admin, fin)).get(doRhLiberado)?.visiveis).toBe(0);
      expect((await arquivos.countDossiesByArquivo([doRhLiberado], admin, rh)).get(doRhLiberado)?.visiveis).toBe(2);
    });

    it('should refuse to remove an Arquivo with Dossiês or shared by another departamento, and remove an empty one', async () => {
      const tentar = async (id: string, quem: JwtPayload): Promise<void> => {
        await manager.query('SAVEPOINT remocao'); // o erro da FK aborta a transação do teste
        try {
          await arquivos.remove(id, quem);
        } catch (error) {
          await manager.query('ROLLBACK TO SAVEPOINT remocao');
          throw error;
        }
      };

      await expect(tentar(doRhLiberado, usuario('do-fin'))).rejects.toThrow(
        'Só quem gerencia os arquivos do departamento dono pode remover este arquivo',
      );
      await expect(tentar(doRhLiberado, usuario('do-rh'))).rejects.toThrow(
        'Este Arquivo tem Dossiês. Mova ou remova os Dossiês antes.',
      );
      await expect(tentar(doFin, usuario('admin'))).rejects.toThrow('Este Arquivo tem Dossiês');
      await tentar(doRh, usuario('do-rh'));
      expect(await manager.countBy(Arquivo, { id: doRh })).toBe(0);
    });
  });

  describe('Indicadores de Dossiês', () => {
    const ESPERADO: Record<string, readonly [string, string, string]> = {
      // total/abertos/encerrados
      'Super Admin': ['5/3/2', '3/2/1', '2/1/1'],
      Administrador: ['5/3/2', '3/2/1', '2/1/1'],
      'usuário do departamento': ['3/2/1', '3/2/1', '0/0/0'],
      'usuário de outro departamento': ['2/1/1', '0/0/0', '2/1/1'],
      'usuário sem departamento': ['0/0/0', '0/0/0', '0/0/0'],
    };

    it.each(PESSOAS)('should match the lists each indicator opens, for %s', async (nome, quem) => {
      const filtros = (): readonly DossieQueryFilter[] => [
        {},
        { search: 'contrato' },
        { status: 'ABERTO' },
        { arquivoId: doFin },
        { arquivoId: doRhLiberado, status: 'ENCERRADO' },
        { classeId },
      ];
      for (const [indice, departamentoId] of [undefined, fin, rh].entries()) {
        const base: DossieQueryFilter = departamentoId ? { departamentoId } : {};
        const geral = await dossies.indicadores(base, quem());
        expect([geral.total, geral.abertos, geral.encerrados].join('/')).toBe(ESPERADO[nome]?.[indice]);

        for (const extra of filtros()) {
          const filtro = { ...base, ...extra };
          const totalDaLista = async (troca: DossieQueryFilter): Promise<number> => {
            const { total, data } = await dossies.findAll({ ...filtro, ...troca, limit: 100 }, quem());
            expect(data).toHaveLength(total);
            return total;
          };
          const indicadores = await dossies.indicadores(filtro, quem());
          expect({ extra, ...indicadores }).toEqual({
            extra,
            total: await totalDaLista({ status: undefined }),
            abertos: await totalDaLista({ status: 'ABERTO' }),
            encerrados: await totalDaLista({ status: 'ENCERRADO' }),
            usaClasse: geral.usaClasse,
          });
        }
      }
    });

    it('should tell that Classe is used only by Dossiês the user can open, whatever the filters', async () => {
      const usa = async (filtro: DossieQueryFilter, quem: keyof typeof ID) =>
        (await dossies.indicadores(filtro, usuario(quem))).usaClasse;

      expect(await usa({ departamentoId: fin, search: 'Avulso' }, 'do-fin')).toBe(true);
      expect(await usa({ departamentoId: rh }, 'do-rh')).toBe(false);
      expect(await usa({}, 'do-rh')).toBe(false);
      expect(await usa({ departamentoId: rh }, 'admin')).toBe(false);
    });

    it('should bring the Arquivo of each listed Dossiê, except one the user cannot open', async () => {
      // Dado antigo: a API hoje exige o mesmo departamento nos dois.
      await dossie('Cruzado', fin, { arquivoId: doRh });
      const nomes = async (quem: JwtPayload) =>
        (await dossies.findAll({ departamentoId: fin }, quem)).data.map((d) => [d.nome, d.arquivo?.nome ?? null]);

      expect(await nomes(usuario('admin'))).toEqual([
        ['Avulso', null], ['Contrato 1', 'Contratos'], ['Contrato 2', 'Contratos'], ['Cruzado', 'Folha'],
      ]);
      expect(await nomes(usuario('do-fin'))).toEqual([
        ['Avulso', null], ['Contrato 1', 'Contratos'], ['Contrato 2', 'Contratos'], ['Cruzado', null],
      ]);
    });
  });

  it('should offer as Responsável who has a perfil in the departamentos and who reaches all of them', async () => {
    const pessoa = async (name: string, dados: Partial<User> = {}, departamentoId?: string): Promise<string> => {
      const { id } = await manager.save(User, { name, email: `${name}@teste.local`, passwordHash: 'x', ...dados });
      if (departamentoId) {
        await manager.save(UserDepartment, { usuarioId: id, departamentoId, perfilId: PERFIL_PRONTO.CONSULTA });
      }
      return id;
    };
    const administra = { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR };
    const bia = await pessoa('bia', {}, fin);
    const ada = await pessoa('ada', administra);
    await pessoa('auditora', { perfilEmpresaId: PERFIL_PRONTO.AUDITOR });
    await pessoa('do rh', {}, rh);
    await pessoa('inativa', { ...administra, isActive: false });
    const suprema = await pessoa('suprema', administra);
    await tornarSuperAdmin(manager, suprema);
    const repositorio = new ArquivosRepository(
      manager.getRepository(Arquivo),
      manager.getRepository(ArquivoDepartment),
      manager.getRepository(Dossie),
      manager.getRepository(Document),
      manager.getRepository(User),
    );

    const oferecidos = async (comSuperAdmin: boolean) =>
      (await repositorio.findResponsaveisDisponiveis([fin], comSuperAdmin))
        // O banco de teste pode ter outras pessoas.
        .filter(({ nome }) => /^(ada|auditora|bia|do rh|inativa|suprema)$/.test(nome));

    const daEmpresa = [{ id: ada, nome: 'ada' }, { id: bia, nome: 'bia' }];
    expect(await oferecidos(false)).toEqual(daEmpresa);
    expect(await oferecidos(true)).toEqual([...daEmpresa, { id: suprema, nome: 'suprema' }]);
    expect(await repositorio.findResponsavel(ada, [fin], false)).toEqual({ id: ada, nome: 'ada' });
    expect(await repositorio.findResponsavel(suprema, [fin], false)).toBeNull();
    expect(await repositorio.findResponsavel(suprema, null, true)).toEqual({ id: suprema, nome: 'suprema' });
  });
});
