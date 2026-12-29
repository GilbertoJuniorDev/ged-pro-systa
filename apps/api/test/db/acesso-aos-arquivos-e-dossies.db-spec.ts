import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  Arquivo,
  ArquivoDepartment,
  Department,
  Document,
  DocumentAccessUser,
  Dossie,
  User,
  type NivelAcesso,
} from '@ged/database';
import { ACOES_NO_ARQUIVO, ACOES_NO_DOSSIE, type AcaoNoArquivo, type AcaoNoDossie } from '@ged/types';
import { lerAcesso } from '@/modules/acesso/acesso';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ArquivosService } from '@/modules/arquivos/arquivos.service';
import { DashboardRepository } from '@/modules/dashboard/dashboard.repository';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import { CASOS_DE_ARQUIVO, CASOS_DE_DOSSIE } from '../fixtures/acesso-aos-arquivos-e-dossies';
import { DEPARTAMENTOS, NOMES_DAS_PESSOAS, idDaPessoa, pessoa, type NomeDaPessoa } from '../fixtures/acesso-aos-documentos';
import { gravarPessoasDoGabarito, tokenDaPessoa as token } from './pessoas-do-gabarito';
import { createTestDataSource } from './test-database';

const { dono: DONO, adicional: ADICIONAL, outro: OUTRO } = DEPARTAMENTOS;

// O gabarito de `test/fixtures/acesso-aos-arquivos-e-dossies.ts` gravado no Postgres: a decisão (abrir,
// `acoes`) e o espelho em SQL (lista, totais, indicadores, Dashboard) dão o mesmo.
describe('Acesso aos Arquivos e Dossiês: a decisão e o espelho em SQL (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let conta: ContaAtualService;
  let arquivos: ArquivosService;
  let dossies: DossiesService;
  let repositorioDeDossies: DossiesRepository;
  let repositorioDeArquivos: ArquivosRepository;
  let dashboard: DashboardRepository;

  const ATIVAS = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);
  const nomes = (itens: readonly { readonly nome: string }[]): string[] => itens.map(({ nome }) => nome).sort();
  // Outras linhas do banco não entram na conta de quem acessa todos os departamentos.
  const DO_GABARITO = 'do gabarito';
  const semSufixo = (itens: readonly string[]): string[] => itens.map((nome) => nome.replace(` ${DO_GABARITO}`, ''));

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    ({ manager } = queryRunner);
    await gravarPessoasDoGabarito(manager);

    for (const { id, nome, nivel } of CASOS_DE_DOSSIE) {
      await manager.insert(Dossie, {
        id, nome: `${nome} ${DO_GABARITO}`, nivelAcesso: nivel, departamentoId: DONO, dataAbertura: new Date(),
      });
    }
    for (const [i, { id, nome, nivel, adicional }] of CASOS_DE_ARQUIVO.entries()) {
      await manager.insert(Arquivo, {
        id, nome: `${nome} ${DO_GABARITO}`, nivelAcesso: nivel, departamentoId: DONO, codigo: `ACDON-2096-${i}`,
        ano: 2096, sequencia: i + 1, dataAbertura: '2096-01-01',
      });
      if (adicional) {
        await manager.insert(ArquivoDepartment, { arquivoId: id, departamentoId: ADICIONAL, tipo: adicional });
      }
    }

    const naoUsado = {} as never;
    const repo = <T extends object>(entidade: new () => T) => manager.getRepository(entidade);
    conta = new ContaAtualService({ manager } as never);
    repositorioDeDossies = new DossiesRepository(repo(Dossie), repo(Document));
    repositorioDeArquivos = new ArquivosRepository(
      repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
    );
    arquivos = new ArquivosService(repositorioDeArquivos, naoUsado, naoUsado, naoUsado, naoUsado, naoUsado, conta);
    dossies = new DossiesService(
      repositorioDeDossies, naoUsado, repositorioDeArquivos, naoUsado, naoUsado, naoUsado, conta,
    );
    dashboard = new DashboardRepository(repo(Document), repo(Arquivo), repo(Department), repo(User), repo(Dossie));
  });

  afterAll(async () => {
    await queryRunner?.rollbackTransaction();
    await queryRunner?.release();
    await dataSource?.destroy();
  });

  const dossiesQue = (quem: NomeDaPessoa, acao?: AcaoNoDossie): string[] =>
    nomes(CASOS_DE_DOSSIE.filter(({ veem, podem }) => (acao ? podem[acao] : veem).includes(quem)));
  const arquivosQue = (quem: NomeDaPessoa, acao?: AcaoNoArquivo): string[] =>
    nomes(CASOS_DE_ARQUIVO.filter(({ veem, podem }) => (acao ? podem[acao] : veem).includes(quem)));

  /** Os que abrem pelo id; os demais respondem 404. */
  async function abertos<T extends { readonly nome: string }>(
    ids: readonly string[],
    abrir: (id: string) => Promise<T>,
  ): Promise<string[]> {
    const lidos: T[] = [];
    for (const id of ids) {
      try {
        lidos.push(await abrir(id));
      } catch (erro) {
        if (!(erro instanceof NotFoundException)) throw erro;
      }
    }
    return semSufixo(nomes(lidos)).sort();
  }

  describe.each(ATIVAS)('%s', (nome) => {
    it('should list, count and open exactly the Dossiês this person sees, saying what can be done', async () => {
      const visiveis = dossiesQue(nome);
      const filtro = { search: DO_GABARITO };

      const { data, total } = await dossies.findAll({ ...filtro, limit: 100 }, token(nome));
      expect(semSufixo(nomes(data)).sort()).toEqual(visiveis);
      expect(total).toBe(visiveis.length);
      expect((await dossies.indicadores(filtro, token(nome))).total).toBe(visiveis.length);
      expect(await abertos(CASOS_DE_DOSSIE.map(({ id }) => id), (id) => dossies.findOne(id, token(nome)))).toEqual(visiveis);

      const acoesDe = await dossies.acoesPara(token(nome));
      for (const acao of ACOES_NO_DOSSIE) {
        const podem = semSufixo(nomes(data.filter((d) => acoesDe(d).includes(acao)))).sort();
        expect({ acao, podem }).toEqual({ acao, podem: dossiesQue(nome, acao) });
      }
    });

    it('should list, count and open exactly the Arquivos this person sees, saying what can be done', async () => {
      const visiveis = arquivosQue(nome);
      const filtro = { search: DO_GABARITO };

      const { data, total } = await arquivos.findAll({ ...filtro, limit: 100 }, token(nome));
      expect(semSufixo(nomes(data)).sort()).toEqual(visiveis);
      expect(total).toBe(visiveis.length);
      expect((await arquivos.indicadores(filtro, token(nome))).total).toBe(visiveis.length);
      expect(await abertos(CASOS_DE_ARQUIVO.map(({ id }) => id), (id) => arquivos.findOne(id, token(nome)))).toEqual(visiveis);

      const adicionais = await arquivos.findAdicionaisByArquivos(data.map(({ id }) => id));
      const acoesDe = await arquivos.acoesPara(token(nome));
      for (const acao of ACOES_NO_ARQUIVO) {
        const podem = data.filter((a) => acoesDe(a, adicionais.get(a.id) ?? []).includes(acao));
        expect({ acao, podem: semSufixo(nomes(podem)).sort() }).toEqual({ acao, podem: arquivosQue(nome, acao) });
      }
    });

    it('should only narrow the lists when filtering by any departamento, and count the same in the Dashboard', async () => {
      const todos = await arquivos.findAll({ search: DO_GABARITO, limit: 100 }, token(nome));
      const pastas = await dossies.findAll({ search: DO_GABARITO, limit: 100 }, token(nome));
      const adicionais = await arquivos.findAdicionaisByArquivos(todos.data.map(({ id }) => id));
      const acesso = await conta.acesso(token(nome));

      for (const departamentoId of [DONO, ADICIONAL, OUTRO]) {
        const filtro = { search: DO_GABARITO, departamentoId };
        const dele = todos.data.filter((a) => [a, ...(adicionais.get(a.id) ?? [])].some((d) => d.departamentoId === departamentoId));
        const filtrados = await arquivos.findAll({ ...filtro, limit: 100 }, token(nome));
        expect(nomes(filtrados.data)).toEqual(nomes(dele));
        expect((await arquivos.indicadores(filtro, token(nome))).total).toBe(dele.length);
        expect(await dashboard.countArquivos({ acesso, departamentoId })).toBe(dele.length);

        const dossiesDele = pastas.data.filter((d) => d.departamentoId === departamentoId);
        expect(nomes((await dossies.findAll({ ...filtro, limit: 100 }, token(nome))).data)).toEqual(nomes(dossiesDele));
      }
      // Sem departamento, todos os que a pessoa vê, dentro e fora do gabarito.
      expect(await dashboard.countArquivos({ acesso })).toBe((await arquivos.indicadores({}, token(nome))).total);
    });
  });

  it('should show nothing to someone deactivated', async () => {
    const acesso = await lerAcesso(manager, idDaPessoa('desativada'));
    if (!acesso) throw new Error('pessoa desativada não gravada');

    expect(await repositorioDeDossies.count({ acesso })).toBe(0);
    expect(await repositorioDeArquivos.count({ acesso })).toBe(0);
  });

  describe('com Documentos que a pessoa não vê', () => {
    let arquivoId: string;
    let dossieId: string;

    beforeEach(async () => {
      await manager.query('SAVEPOINT itens');
      arquivoId = CASOS_DE_ARQUIVO[0]?.id ?? '';
      ({ id: dossieId } = await manager.save(Dossie, {
        nome: 'Com itens', departamentoId: DONO, arquivoId, dataAbertura: new Date(),
      }));
    });
    afterEach(() => manager.query('ROLLBACK TO SAVEPOINT itens'));

    let sequencia = 0;
    async function guardar(nivelAcesso: NivelAcesso, dados: Partial<Document> = {}): Promise<string> {
      sequencia += 1;
      const { id } = await manager.save(Document, {
        nome: 'Guardado', nivelAcesso, departamentoId: DONO, dossieId, origem: 'NATO_DIGITAL',
        dataDocumento: new Date(), faseDesde: new Date(), numeroProtocolo: `2097/${String(sequencia).padStart(6, '0')}`,
        arquivoNome: 'd.pdf', arquivoChave: `documentos/oculto-${sequencia}.pdf`, arquivoMimeType: 'application/pdf',
        arquivoTamanho: 1, ...dados,
      });
      return id;
    }

    const tentar = async (remover: () => Promise<void>): Promise<string> => {
      await manager.query('SAVEPOINT remocao'); // O erro da chave estrangeira aborta a transação do teste.
      try {
        await remover();
        return 'removeu';
      } catch (erro) {
        if (!(erro instanceof ConflictException)) throw erro;
        return erro.message;
      } finally {
        await manager.query('ROLLBACK TO SAVEPOINT remocao');
      }
    };
    const removerDossie = (quem: NomeDaPessoa) => tentar(() => dossies.remove(dossieId, token(quem)));
    const removerArquivo = (quem: NomeDaPessoa) => tentar(() => arquivos.remove(arquivoId, token(quem)));

    it.each<[string, NivelAcesso, Partial<Document>]>([
      ['a Sigiloso', 'SIGILOSO', {}],
      ['a Sigiloso in the Lixeira', 'SIGILOSO', { excluidoEm: new Date(), motivoExclusao: 'x' }],
      ['one of another departamento', 'RESTRITO', { departamentoId: OUTRO }],
      ['one without departamento or author', 'RESTRITO', { departamentoId: null, criadoPor: null }],
    ])('should be kept with what holds it, when it is %s', async (_qual, nivel, dados) => {
      await guardar('PUBLICO');
      expect(await removerDossie('gestor no dono')).toBe('removeu');

      await guardar(nivel, dados);

      expect(await removerDossie('gestor no dono')).toBe('Este Dossiê guarda itens que você não pode excluir');
      expect(await removerArquivo('gestor no dono')).toBe('Este Arquivo guarda itens que você não pode excluir');
    });

    it('should not hold back who sees it, by perfil or by being released', async () => {
      const documentId = await guardar('SIGILOSO');
      const DEPOIS_OS_DOSSIES = 'Este Arquivo tem Dossiês. Mova ou remova os Dossiês antes.';

      expect(await removerDossie('gestor com sigilosos no dono')).toBe('removeu');
      expect(await removerArquivo('gestor com sigilosos no dono')).toBe(DEPOIS_OS_DOSSIES);

      expect(await removerDossie('liberada que é gestora no dono')).not.toBe('removeu');
      await manager.insert(DocumentAccessUser, { documentId, usuarioId: idDaPessoa('liberada que é gestora no dono') });
      expect(await removerDossie('liberada que é gestora no dono')).toBe('removeu');
    });
  });
});
