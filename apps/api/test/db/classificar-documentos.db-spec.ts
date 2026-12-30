import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import {
  ARQUIVO_STATUS,
  Arquivo,
  ArquivoDepartment,
  Classe,
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DOSSIE_STATUS,
  Dossie,
  MODO_USO,
  Temporalidade,
  User,
} from '@ged/database';
import type { ModoUso } from '@ged/database';
import type { JwtPayload, PermissaoDoDepartamento } from '@ged/types';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ClassesRepository } from '@/modules/classes/classes.repository';
import { ClassesService } from '@/modules/classes/classes.service';
import { TemporalidadesRepository } from '@/modules/classes/temporalidades.repository';
import { ClassificarDocumentosService } from '@/modules/classificar-documentos/classificar-documentos.service';
import { ClassificarEmLoteUseCase } from '@/modules/classificar-documentos/use-cases/classificar-em-lote.use-case';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import { acessoDoToken } from '../fakes/acesso.fakes';
import { createTestDataSource } from './test-database';

const ADMIN = '00000000-0000-4000-8000-00000000ad01';

// A fila Classificar documentos pelos serviços e contra Postgres real. Cada teste é revertido.
describe('Fila Classificar documentos (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let fila: ClassificarDocumentosService;
  let documents: DocumentsService;
  let dossies: DossiesService;
  let fin: string;
  let autor: string;
  let leitor: string;
  let classeId: string;
  let sequencia: number;
  let permissoesDoLeitor: readonly PermissaoDoDepartamento[] | undefined;
  /** O que outra pessoa grava depois de o lote ser conferido e antes de ele ser gravado. */
  let nesseMeioTempo: () => Promise<unknown>;

  const quem = (sub: string): JwtPayload => ({
    sub,
    superAdmin: false,
    email: 'x@teste.local',
    departamentoAtivoId: fin,
  });

  async function documento(nome: string, campos: Record<string, unknown> = {}): Promise<string> {
    sequencia += 1;
    const linha = {
      nome,
      origem: 'NATO_DIGITAL',
      nivel_acesso: 'PUBLICO',
      data_documento: '2026-01-01',
      fase_desde: '2026-01-01',
      numero_protocolo: `2096/${String(sequencia).padStart(6, '0')}`,
      arquivo_nome: 'd.pdf',
      arquivo_chave: `documentos/fila-${sequencia}.pdf`,
      arquivo_mime_type: 'application/pdf',
      arquivo_tamanho: 10,
      departamento_id: fin,
      criado_por: autor,
      ...campos,
    };
    const colunas = Object.keys(linha);
    const valores = colunas.map((_, indice) => `$${indice + 1}`);
    const linhas: { id: string }[] = await manager.query(
      `INSERT INTO documents (${colunas.join(', ')}) VALUES (${valores.join(', ')}) RETURNING id`,
      Object.values(linha),
    );
    return linhas[0]?.id ?? '';
  }

  const dossie = async (nome: string, campos: Partial<Dossie> = {}): Promise<string> =>
    (
      await manager.save(Dossie, {
        nome,
        departamentoId: fin,
        dataAbertura: new Date(2026, 0, 2),
        ...campos,
      })
    ).id;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });
  afterAll(async () => {
    await dataSource?.destroy();
  });

  beforeEach(async () => {
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    ({ manager } = queryRunner);
    sequencia = 0;
    permissoesDoLeitor = undefined;
    nesseMeioTempo = () => Promise.resolve();
    fin = (await manager.save(Department, { nome: 'Financeiro da fila', sigla: 'TSTFILA' })).id;
    const usuario = async (email: string): Promise<string> =>
      (await manager.save(User, { name: email, email, passwordHash: 'x' })).id;
    autor = await usuario('autor-fila@teste.local');
    leitor = await usuario('leitor-fila@teste.local');
    classeId = (await manager.save(Classe, { codigo: '996.1', nome: 'Classe da fila' })).id;

    // Os dois usuários são só do Financeiro.
    const conta = {
      acesso: (token: JwtPayload) =>
        Promise.resolve(acessoDoToken(token, token.sub === ADMIN ? 'TODOS' : [fin], token.sub === leitor ? permissoesDoLeitor : undefined)),
    } as never;
    const modo = {
      permite: (modos: readonly ModoUso[]) => Promise.resolve(modos.includes(MODO_USO.GED)),
    } as never;
    const naoUsado = {} as never;
    const repo = <T extends object>(entidade: new () => T) => manager.getRepository(entidade);
    const classes = new ClassesService(
      new ClassesRepository(repo(Classe)),
      new TemporalidadesRepository(repo(Temporalidade)),
      repo(Department),
      { manager } as never,
    );
    const banco = {
      manager,
      transaction: (trabalho: (m: EntityManager) => Promise<unknown>) => manager.transaction(trabalho),
    } as never;
    documents = new DocumentsService(
      new DocumentsRepository(repo(Document)),
      naoUsado, naoUsado, classes, repo(Dossie), repo(DocumentAccessDepartment), repo(DocumentAccessUser),
      banco, naoUsado, modo, conta,
    );
    const arquivos = new ArquivosRepository(
      repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
    );
    dossies = new DossiesService(
      new DossiesRepository(repo(Dossie), repo(Document)),
      repo(Department), arquivos, classes, naoUsado, modo, conta,
    );
    fila = new ClassificarDocumentosService(
      dossies, documents, classes, new ClassificarEmLoteUseCase({
        transaction: async (trabalho: (m: EntityManager) => Promise<unknown>) => {
          await nesseMeioTempo();
          return manager.transaction(trabalho);
        },
      } as never), conta,
    );
  });

  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  /** Se o lote com só este item é aceito; o que ele gravar é desfeito. */
  async function aceito(
    lote: { readonly dossieIds?: string[]; readonly documentIds?: string[] },
    user: JwtPayload,
  ): Promise<boolean> {
    await manager.query('SAVEPOINT tentativa');
    try {
      await fila.classificar({ classeId, departamentoId: fin, ...lote }, user);
      return true;
    } catch {
      return false;
    } finally {
      await manager.query('ROLLBACK TO SAVEPOINT tentativa');
    }
  }

  it('should say of every item, for each papel, exactly whether the lote accepts it', async () => {
    const arquivo = await manager.save(Arquivo, {
      nome: 'Encerrado',
      codigo: 'TST-9600',
      ano: 2026,
      sequencia: 9600,
      dataAbertura: '2026-01-02',
      departamentoId: fin,
      status: ARQUIVO_STATUS.ENCERRADO,
      dataEncerramento: new Date(),
    });
    await documento('do departamento');
    await documento('sem departamento, público', { departamento_id: null });
    await documento('sem departamento, restrito', { departamento_id: null, nivel_acesso: 'RESTRITO' });
    await dossie('aberto');
    await dossie('encerrado', { status: DOSSIE_STATUS.ENCERRADO, dataEncerramento: new Date() });
    await dossie('em Arquivo encerrado', { arquivoId: arquivo.id });
    const comTransferido = await dossie('com documento transferido');
    await documento('transferido', { dossie_id: comTransferido, fase: 'INTERMEDIARIA' });

    const situacao = async (user: JwtPayload): Promise<Record<string, string | null>> => {
      const filtro = { departamentoId: fin, limit: 100 };
      const pastas = await fila.listarDossies(filtro, user);
      const avulsos = await fila.listarDocumentos({ ...filtro, incluirSemDepartamento: true }, user);
      const lidos: Record<string, string | null> = {};
      for (const { item, impedimento } of pastas.data) {
        const aceita = await aceito({ dossieIds: [item.id] }, user);
        expect([item.nome, aceita]).toEqual([item.nome, impedimento === null]);
        lidos[item.nome] = impedimento;
      }
      for (const { item, impedimento } of avulsos.data) {
        const aceita = await aceito({ documentIds: [item.id] }, user);
        expect([item.nome, aceita]).toEqual([item.nome, impedimento === null]);
        lidos[item.nome] = impedimento;
      }
      return lidos;
    };

    const pastas = {
      aberto: null,
      encerrado: 'DOSSIE_ENCERRADO',
      'em Arquivo encerrado': 'ARQUIVO_ENCERRADO',
      'com documento transferido': 'ITENS_DO_DOSSIE',
    };
    const tudo = {
      ...pastas,
      'do departamento': null,
      'sem departamento, público': null,
      'sem departamento, restrito': null,
    };
    expect(await situacao(quem(ADMIN))).toEqual(tudo);
    expect(await situacao(quem(autor))).toEqual(tudo);
    // Vê o público sem departamento, mas só o autor ou quem acessa todos os departamentos o classifica.
    expect(await situacao(quem(leitor))).toEqual({
      ...pastas,
      'do departamento': null,
      'sem departamento, público': 'SEM_ALCANCE',
    });
    // Vê tudo do departamento e não classifica nada nele: a fila nem abre, e o lote recusa cada um.
    permissoesDoLeitor = ['VISUALIZAR', 'EDITAR_DOCUMENTOS'];
    await expect(fila.listarDossies({ departamentoId: fin }, quem(leitor))).rejects.toThrow('permissão');
    const { data } = await dossies.findAll({ departamentoId: fin }, quem(leitor));
    expect(data).toHaveLength(4);
    for (const { id } of data) expect(await aceito({ dossieIds: [id] }, quem(leitor))).toBe(false);
  });

  it('should leave out of the lote what left the fila while it was being checked', async () => {
    const outra = (await manager.save(Classe, { codigo: '996.2', nome: 'Outra Classe' })).id;
    const destino = (await manager.save(Department, { nome: 'Destino da fila', sigla: 'TSTDEST' })).id;
    const receptor = await dossie('receptor', { classeId: outra });
    const mudancas: Readonly<Record<string, Partial<Pick<Document, 'classeId' | 'dossieId' | 'excluidoEm' | 'motivoExclusao' | 'departamentoId' | 'fase'>>>> = {
      'recebeu Classe': { classeId: outra },
      'entrou num Dossiê': { dossieId: receptor },
      'foi à Lixeira': { excluidoEm: new Date(), motivoExclusao: 'duplicado' },
      'mudou de departamento': { departamentoId: destino },
      'mudou de Fase': { fase: 'INTERMEDIARIA' },
    };
    const ids = new Map<string, string>();
    for (const nome of [...Object.keys(mudancas), 'continua']) ids.set(nome, await documento(nome));
    const semDepartamento = await documento('recebeu departamento', { departamento_id: null });
    const aberto = await dossie('continua aberto');
    const encerrado = await dossie('encerrado agora');
    nesseMeioTempo = async () => {
      for (const [nome, mudanca] of Object.entries(mudancas)) await manager.update(Document, ids.get(nome) ?? '', mudanca);
      await manager.update(Document, semDepartamento, { departamentoId: destino });
      await manager.update(Dossie, encerrado, { status: DOSSIE_STATUS.ENCERRADO, dataEncerramento: new Date() });
    };

    const { dossies: gravados, documentos, itensNaoClassificados } = await fila.classificar(
      { classeId, departamentoId: fin, dossieIds: [aberto, encerrado], documentIds: [...ids.values(), semDepartamento] },
      quem(ADMIN),
    );

    expect(gravados.map(({ depois }) => depois)).toEqual([expect.objectContaining({ id: aberto, classeId })]);
    expect(documentos.map(({ depois }) => depois)).toEqual([expect.objectContaining({ id: ids.get('continua'), classeId })]);
    const deFora = [...ids].flatMap(([nome, id]) => (nome === 'continua' ? [] : [id]));
    expect(itensNaoClassificados.map(({ id }) => id).sort()).toEqual([...deFora, semDepartamento, encerrado].sort());
    for (const { motivo } of itensNaoClassificados) expect(motivo).toMatch(/não está mais na fila/);
    for (const [nome, mudanca] of Object.entries(mudancas)) {
      const { classeId: gravada } = await manager.findOneByOrFail(Document, { id: ids.get(nome) });
      expect([nome, gravada]).toEqual([nome, mudanca.classeId ?? null]);
    }

    // Nenhum restou: o lote é recusado, com cada um deles.
    const ultimo = await documento('último');
    nesseMeioTempo = () => manager.update(Document, ultimo, { classeId: outra });
    await expect(fila.classificar({ classeId, departamentoId: fin, documentIds: [ultimo] }, quem(ADMIN))).rejects.toMatchObject({
      status: 409,
      response: { details: { itensNaoClassificados: [expect.objectContaining({ id: ultimo, tipo: 'documento' })] } },
    });
  });

  it('should count the days without Classe since the item was created', async () => {
    const id = await documento('antigo');
    // Pelo driver, que grava e lê no mesmo fuso, seja qual for o do processo.
    await manager.update(Document, id, { createdAt: new Date(Date.now() - 10 * 86_400_000) });
    await documento('de hoje');

    const { data } = await fila.listarDocumentos({ departamentoId: fin }, quem(autor));

    const dias = Object.fromEntries(data.map(({ item, diasSemClasse }) => [item.nome, diasSemClasse]));
    expect(dias).toEqual({ antigo: 10, 'de hoje': 0 });
  });

  it('should count from the day a document lost the Classe of its Dossiê, removed or left', async () => {
    const antigo = { created_at: '2026-01-05' };
    const removido = await dossie('removido', { classeId });
    await documento('de Dossiê removido', { ...antigo, dossie_id: removido });
    const deixado = await dossie('deixado', { classeId });
    const saiu = await documento('saiu do Dossiê', { ...antigo, dossie_id: deixado });
    // Já estava sem Classe dentro do Dossiê: continua contando do começo.
    const semClasse = await dossie('sem Classe');
    await documento('de Dossiê sem Classe', { ...antigo, dossie_id: semClasse });
    const administrador = quem(ADMIN);

    await dossies.remove(removido, administrador);
    await dossies.remove(semClasse, administrador);
    await documents.update(saiu, { dossieId: null }, administrador);

    const { data } = await fila.listarDocumentos({ departamentoId: fin }, administrador);
    const dias = Object.fromEntries(data.map(({ item, diasSemClasse }) => [item.nome, diasSemClasse]));
    expect(dias).toMatchObject({ 'de Dossiê removido': 0, 'saiu do Dossiê': 0 });
    expect(dias['de Dossiê sem Classe']).toBeGreaterThan(300);
  });
});
