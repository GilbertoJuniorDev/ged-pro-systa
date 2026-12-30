import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Classe,
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  MODO_USO,
  User,
  UserDepartment,
  type ModoUso,
} from '@ged/database';
import type { PendenciasDoDepartamentoDto } from '@ged/types';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ClassificarDocumentosService } from '@/modules/classificar-documentos/classificar-documentos.service';
import { DashboardRepository } from '@/modules/dashboard/dashboard.repository';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  permissoesPorDepartamento,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';
import { CASOS_DE_DOSSIE } from '../fixtures/acesso-aos-arquivos-e-dossies';
import { gravarPessoasDoGabarito, tokenDaPessoa as token } from './pessoas-do-gabarito';
import { createTestDataSource } from './test-database';

// As pendências da seleção contra Postgres real, para cada pessoa do gabarito: cada número é o total que
// a lista correspondente mostra a ela naquele departamento.
describe('Pendências da seleção de departamento (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let dashboard: DashboardService;
  let documents: DocumentsService;
  let fila: ClassificarDocumentosService;
  let conta: ContaAtualService;
  let modoUso: ModoUso = MODO_USO.GED;
  let sequencia = 0;

  const ATIVAS = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);
  const TODOS_OS_DEPARTAMENTOS = Object.values(DEPARTAMENTOS);
  const VENCIDA = new Date(Date.UTC(2020, 0, 1));
  const FUTURA = new Date(Date.UTC(2099, 0, 1));

  /** Cada caso do gabarito em cada departamento e sem departamento, num destes estados. */
  const ESTADOS = {
    'vencido em Dossiê': { validade: VENCIDA, emDossie: true },
    'vencido avulso': { validade: VENCIDA },
    'no prazo': { validade: FUTURA, emDossie: true },
    'sem Validade': {},
    'vencido com Classe': { validade: VENCIDA, comClasse: true },
    'vencido na Lixeira': { validade: VENCIDA, excluidoEm: new Date() },
    'sem Classe na Lixeira': { excluidoEm: new Date() },
    'vencido com exclusão pedida': { validade: VENCIDA, exclusaoSolicitadaEm: new Date() },
  } as const;

  async function acervo(): Promise<void> {
    const classe = await manager.save(Classe, { codigo: '996.1', nome: 'Classe das pendências' });
    const dossie = await manager.save(Dossie, {
      nome: 'Dossiê classificado', departamentoId: DEPARTAMENTOS.dono, classeId: classe.id, dataAbertura: new Date(),
    });
    for (const departamentoId of TODOS_OS_DEPARTAMENTOS) {
      for (const { nome, nivel } of CASOS_DE_DOSSIE) {
        await manager.save(Dossie, { nome, departamentoId, nivelAcesso: nivel, dataAbertura: new Date() });
      }
    }
    for (const departamento of [...TODOS_OS_DEPARTAMENTOS, null]) {
      for (const [nomeDoEstado, estado] of Object.entries(ESTADOS)) {
        for (const caso of CASOS) {
          sequencia += 1;
          const { id } = await manager.save(Document, {
            nome: `${caso.documento}, ${nomeDoEstado}`,
            nivelAcesso: caso.nivel,
            departamentoId: departamento,
            criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
            dossieId: 'emDossie' in estado && departamento !== null ? dossie.id : null,
            classeId: 'comClasse' in estado ? classe.id : null,
            validade: 'validade' in estado ? estado.validade : null,
            excluidoEm: 'excluidoEm' in estado ? estado.excluidoEm : null,
            motivoExclusao: 'excluidoEm' in estado ? 'x' : null,
            exclusaoSolicitadaEm: 'exclusaoSolicitadaEm' in estado ? estado.exclusaoSolicitadaEm : null,
            motivoExclusaoSolicitada: 'exclusaoSolicitadaEm' in estado ? 'x' : null,
            origem: 'NATO_DIGITAL',
            dataDocumento: new Date(),
            faseDesde: new Date(),
            numeroProtocolo: `2095/${String(sequencia).padStart(6, '0')}`,
            arquivoNome: 'd.pdf',
            arquivoChave: `documentos/pendencias-${sequencia}.pdf`,
            arquivoMimeType: 'application/pdf',
            arquivoTamanho: 1,
          });
          if (caso.adicional && departamento !== DEPARTAMENTOS.adicional) {
            await manager.insert(DocumentAccessDepartment, {
              documentId: id, departamentoId: DEPARTAMENTOS.adicional, tipo: caso.adicional,
            });
          }
          for (const liberada of caso.liberadas ?? []) {
            await manager.insert(DocumentAccessUser, { documentId: id, usuarioId: idDaPessoa(liberada) });
          }
        }
      }
    }
  }

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    ({ manager } = queryRunner);
    await gravarPessoasDoGabarito(manager);
    await acervo();

    const naoUsado = {} as never;
    const repo = <T extends object>(entidade: new () => T) => manager.getRepository(entidade);
    const modo = {
      obterModoAtual: () => Promise.resolve({ modoUso, modoAlteradoEm: null }),
      permite: () => Promise.resolve(true),
    } as never;
    conta = new ContaAtualService({ manager } as never);
    documents = new DocumentsService(
      new DocumentsRepository(repo(Document)),
      naoUsado, naoUsado, naoUsado, naoUsado, repo(DocumentAccessDepartment), repo(DocumentAccessUser),
      naoUsado, naoUsado, modo, conta,
    );
    const arquivos = new ArquivosRepository(
      repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
    );
    const dossies = new DossiesRepository(repo(Dossie), repo(Document));
    fila = new ClassificarDocumentosService(
      new DossiesService(dossies, naoUsado, arquivos, naoUsado, naoUsado, naoUsado, conta),
      documents, naoUsado, naoUsado, conta,
    );
    dashboard = new DashboardService(
      new DashboardRepository(repo(Document), repo(Arquivo), repo(Department), repo(User), repo(Dossie)),
      modo,
      naoUsado,
      conta,
    );
  });

  afterAll(async () => {
    await queryRunner?.rollbackTransaction();
    await queryRunner?.release();
    await dataSource?.destroy();
  });

  /** O que as próprias telas mostram: os departamentos da seleção e, em cada um, o total de cada lista. */
  async function dasListas(nome: NomeDaPessoa): Promise<PendenciasDoDepartamentoDto[]> {
    const quem = token(nome);
    const { departamentos } = await conta.perfil(quem.sub);
    const linhas: PendenciasDoDepartamentoDto[] = [];
    for (const { id: departamentoId, permissoes } of departamentos) {
      const abreDocumentos = permissoes.includes('VISUALIZAR');
      const abreFila = modoUso === MODO_USO.GED && abreDocumentos && permissoes.includes('CLASSIFICAR');
      linhas.push({
        departamentoId,
        vencidos: abreDocumentos
          ? (await documents.findAll({ departamentoId, validade: 'VENCIDOS', limit: 1 }, quem)).total
          : null,
        paraClassificar: abreFila
          ? (await fila.listarDossies({ departamentoId, limit: 1 }, quem)).total +
            (await fila.listarDocumentos({ departamentoId, incluirSemDepartamento: true, limit: 1 }, quem)).total
          : null,
      });
    }
    return linhas;
  }

  const ordenadas = (linhas: readonly PendenciasDoDepartamentoDto[]) =>
    [...linhas].sort((a, b) => a.departamentoId.localeCompare(b.departamentoId));

  describe.each([MODO_USO.GED, MODO_USO.RED])('no %s', (modo) => {
    it.each(ATIVAS)('should count for %s what each list shows, in each departamento', async (nome) => {
      modoUso = modo;
      const listas = await dasListas(nome);

      expect(ordenadas(await dashboard.getPendencias(token(nome)))).toEqual(ordenadas(listas));
    });
  });

  it('should count something of each list, or the comparison would prove nothing', async () => {
    modoUso = MODO_USO.GED;
    const gestor = await dashboard.getPendencias(token('gestor com sigilosos no dono'));
    const dono = gestor.find(({ departamentoId }) => departamentoId === DEPARTAMENTOS.dono);

    expect(dono?.vencidos).toBeGreaterThan(0);
    expect(dono?.paraClassificar).toBeGreaterThan(0);
  });

  it('should count one shared as vencido in both departamentos, and for classificar only in the owner', async () => {
    modoUso = MODO_USO.GED;
    await manager.query('SAVEPOINT compartilhado');
    try {
      const quem = token('todos os departamentos');
      const de = async () =>
        Object.fromEntries((await dashboard.getPendencias(quem)).map((linha) => [linha.departamentoId, linha]));
      const antes = await de();
      const { id } = await manager.save(Document, {
        nome: 'Compartilhado', nivelAcesso: 'RESTRITO', departamentoId: DEPARTAMENTOS.dono, validade: VENCIDA,
        dataDocumento: new Date(), faseDesde: new Date(), numeroProtocolo: '2095/900000',
        arquivoNome: 'd.pdf', arquivoChave: 'documentos/compartilhado.pdf', arquivoMimeType: 'application/pdf', arquivoTamanho: 1,
      });
      await manager.insert(DocumentAccessDepartment, { documentId: id, departamentoId: DEPARTAMENTOS.adicional, tipo: 'EDICAO' });
      const depois = await de();

      const aumento = (departamentoId: string) => ({
        vencidos: (depois[departamentoId]?.vencidos ?? 0) - (antes[departamentoId]?.vencidos ?? 0),
        paraClassificar: (depois[departamentoId]?.paraClassificar ?? 0) - (antes[departamentoId]?.paraClassificar ?? 0),
      });
      expect(aumento(DEPARTAMENTOS.dono)).toEqual({ vencidos: 1, paraClassificar: 1 });
      expect(aumento(DEPARTAMENTOS.adicional)).toEqual({ vencidos: 1, paraClassificar: 0 });
      expect(aumento(DEPARTAMENTOS.outro)).toEqual({ vencidos: 0, paraClassificar: 0 });
    } finally {
      await manager.query('ROLLBACK TO SAVEPOINT compartilhado');
    }
  });

  it('should leave out an inactive departamento', async () => {
    modoUso = MODO_USO.GED;
    await manager.query('SAVEPOINT inativo');
    try {
      await manager.update(Department, DEPARTAMENTOS.outro, { isActive: false });
      const linhas = await dashboard.getPendencias(token('Super Admin'));

      expect(linhas.map(({ departamentoId }) => departamentoId)).not.toContain(DEPARTAMENTOS.outro);
      expect(ordenadas(linhas)).toEqual(ordenadas(await dasListas('Super Admin')));
    } finally {
      await manager.query('ROLLBACK TO SAVEPOINT inativo');
    }
  });

  it('should answer for who has no departamento with no line', async () => {
    expect(await dashboard.getPendencias(token('sem perfil'))).toEqual([]);
  });

  /** Quantas idas ao banco um pedido faz, com a pessoa em `quantos` departamentos, todos com a fila. */
  async function consultasCom(quantos: number): Promise<{ consultas: number; linhas: number }> {
    await manager.query('SAVEPOINT muitos');
    try {
      const nome: NomeDaPessoa = 'gestor no dono';
      const [[, permissoes]] = permissoesPorDepartamento(nome) as [[string, unknown]];
      const vinculo = await manager.findOneOrFail(UserDepartment, { where: { usuarioId: idDaPessoa(nome) } });
      expect(permissoes).toContain('CLASSIFICAR');
      for (let i = 1; i < quantos; i += 1) {
        const { id } = await manager.save(Department, { nome: `Muitos ${i}`, sigla: `M${i}` });
        await manager.insert(UserDepartment, { usuarioId: idDaPessoa(nome), departamentoId: id, perfilId: vinculo.perfilId });
      }
      const espia = jest.spyOn(queryRunner, 'query');
      const linhas = await dashboard.getPendencias(token(nome));
      const consultas = espia.mock.calls.length;
      espia.mockRestore();
      return { consultas, linhas: linhas.length };
    } finally {
      await manager.query('ROLLBACK TO SAVEPOINT muitos');
    }
  }

  it('should ask the database the same number of times for 2 and for 300 departamentos', async () => {
    modoUso = MODO_USO.GED;
    const com2 = await consultasCom(2);
    const com300 = await consultasCom(300);

    expect(com2.linhas).toBe(2);
    expect(com300.linhas).toBe(300);
    expect(com300.consultas).toBe(com2.consultas);
    // Acesso, departamentos e uma consulta por lista.
    expect(com2.consultas).toBeLessThanOrEqual(10);
  });
});
