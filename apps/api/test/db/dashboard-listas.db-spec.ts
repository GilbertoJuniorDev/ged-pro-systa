import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Classe,
  Department,
  DESTINACAO_FINAL,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  DOCUMENT_FASE,
  Dossie,
  EVENTO_INICIO,
  MODO_USO,
  Temporalidade,
  TipoDocumental,
  UNIDADE_PRAZO,
  User,
} from '@ged/database';
import type { ModoUso } from '@ged/database';
import { PERMISSOES_DO_DEPARTAMENTO, type DashboardSummaryDto, type JwtPayload } from '@ged/types';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ArquivosService } from '@/modules/arquivos/arquivos.service';
import { ClassificarDocumentosService } from '@/modules/classificar-documentos/classificar-documentos.service';
import { DashboardRepository } from '@/modules/dashboard/dashboard.repository';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import type { DocumentResponseDto } from '@/modules/documents/dto/document-response.dto';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import type { DocumentQueryFilter } from '@/modules/documents/interfaces/document-repository.interface';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import { acessoDoToken } from '../fakes/acesso.fakes';
import { createTestDataSource } from './test-database';

const ADMIN = '00000000-0000-4000-8000-00000000ad01';
const SUPER_ADMIN = '00000000-0000-4000-8000-00000000ad02';

// Cada indicador do Dashboard e a lista que o seu atalho abre, pelos serviços e contra Postgres
// real, para cada pessoa: o número é sempre o total da lista. Cada teste é revertido.
describe('Dashboard e as listas que ele abre (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let dashboard: DashboardService;
  let documents: DocumentsService;
  let arquivos: ArquivosService;
  let dossies: DossiesService;
  let fila: ClassificarDocumentosService;
  let modoUso: ModoUso;
  let fin: string;
  let rh: string;
  let autor: string;
  let sequencia: number;

  const aoRelogio = (instante: string): void => {
    // Só o relógio: o driver do Postgres precisa dos timers de verdade.
    jest.useFakeTimers({
      now: new Date(instante),
      doNotFake: [
        'nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout',
        'setInterval', 'clearInterval', 'queueMicrotask', 'performance', 'hrtime',
      ],
    });
  };

  const usuario = (sub: string): JwtPayload => ({ sub, email: 'x@teste.local', superAdmin: sub === SUPER_ADMIN });

  async function documento(nome: string, campos: Record<string, unknown> = {}): Promise<void> {
    sequencia += 1;
    const linha = {
      nome,
      origem: 'NATO_DIGITAL',
      nivel_acesso: 'PUBLICO',
      data_documento: '2026-12-01',
      fase_desde: '2026-12-01',
      numero_protocolo: `2097/${String(sequencia).padStart(6, '0')}`,
      arquivo_nome: 'd.pdf',
      arquivo_chave: `documentos/d-${sequencia}.pdf`,
      arquivo_mime_type: 'application/pdf',
      arquivo_tamanho: 10,
      departamento_id: fin,
      ...campos,
    };
    const colunas = Object.keys(linha);
    await manager.query(
      `INSERT INTO documents (${colunas.join(', ')}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(linha),
    );
  }

  async function temporalidade(codigo: string, campos: Partial<Temporalidade> = {}): Promise<Temporalidade> {
    const classe = await manager.save(Classe, { codigo, nome: `Classe ${codigo}` });
    return manager.save(Temporalidade, {
      classeId: classe.id,
      versao: 1,
      prazoCorrente: 1,
      prazoIntermediario: 1,
      unidade: UNIDADE_PRAZO.MESES,
      eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
      destinacao: DESTINACAO_FINAL.ELIMINACAO,
      vigenteDesde: '2020-01-01',
      ...campos,
    });
  }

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
    modoUso = MODO_USO.GED;
    fin = (await manager.save(Department, { nome: 'Financeiro de teste', sigla: 'TSTFIN' })).id;
    rh = (await manager.save(Department, { nome: 'RH de teste', sigla: 'TSTRH' })).id;
    const salvar = async (email: string): Promise<string> =>
      (await manager.save(User, { name: email, email, passwordHash: 'x' })).id;
    autor = await salvar('autor-dash@teste.local');
    const leitor = await salvar('leitor-dash@teste.local');
    const deSigilosos = await salvar('sigilosos-dash@teste.local');

    const vinculos: Record<string, string[]> = { [autor]: [fin, rh], [leitor]: [fin], [deSigilosos]: [fin] };
    const conta = {
      acesso: (token: JwtPayload) =>
        Promise.resolve(
          acessoDoToken(token, token.sub === ADMIN ? 'TODOS' : (vinculos[token.sub] ?? []), token.sub === deSigilosos ? PERMISSOES_DO_DEPARTAMENTO : undefined),
        ),
    } as never;
    const modo = {
      obterModoAtual: () => Promise.resolve({ modoUso, modoAlteradoEm: null }),
      permite: (modos: readonly ModoUso[]) => Promise.resolve(modos.includes(modoUso)),
    } as never;
    // Só o que as listas e o resumo usam; as demais dependências não participam.
    const naoUsado = {} as never;
    const repo = <T extends object>(entidade: new () => T) => manager.getRepository(entidade);
    dashboard = new DashboardService(
      new DashboardRepository(repo(Document), repo(Arquivo), repo(Dossie)),
      modo,
      { findSingletonOrNull: () => Promise.resolve(null) } as never,
      conta,
    );
    documents = new DocumentsService(
      new DocumentsRepository(repo(Document)),
      naoUsado, naoUsado, naoUsado, naoUsado, repo(DocumentAccessDepartment), repo(DocumentAccessUser),
      naoUsado, naoUsado, modo, conta,
    );
    const arquivosRepository = new ArquivosRepository(
      repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
    );
    arquivos = new ArquivosService(
      arquivosRepository,
      naoUsado, naoUsado, naoUsado, naoUsado, naoUsado, conta,
    );
    dossies = new DossiesService(
      new DossiesRepository(repo(Dossie), repo(Document)),
      naoUsado, arquivosRepository, naoUsado, naoUsado, naoUsado, conta,
    );
    fila = new ClassificarDocumentosService(dossies, documents, naoUsado, naoUsado, conta);
    pessoas = [
      ['Super Admin', usuario(SUPER_ADMIN)],
      ['Administrador', usuario(ADMIN)],
      ['usuário do departamento', usuario(leitor)],
      ['usuário autor, de dois departamentos', usuario(autor)],
      ['usuário com "Acessar sigilosos"', usuario(deSigilosos)],
    ];
  });

  const alcancados = (nome: string): readonly string[] =>
    nome === 'usuário do departamento' || nome === 'usuário com "Acessar sigilosos"' ? [fin] : [fin, rh];

  let pessoas: readonly (readonly [string, JwtPayload])[];

  afterEach(async () => {
    jest.useRealTimers();
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  /** Um Acervo com cada caso que um dos predicados distingue, no FIN, no RH e sem departamento. */
  async function acervo(): Promise<void> {
    const porData = await temporalidade('997.1');
    const porEncerramento = await temporalidade('997.2', { eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE });
    const classificado = { classe_id: porData.classeId, temporalidade_id: porData.id };

    let numero = 9000;
    const arquivo = async (departamentoId: string, dataEncerramento: Date | null = null): Promise<string> => {
      numero += 1;
      const { id } = await manager.save(Arquivo, {
        nome: `Arquivo ${numero}`,
        codigo: `TST-${numero}`,
        ano: 2026,
        sequencia: numero,
        dataAbertura: '2026-01-02',
        departamentoId,
        dataEncerramento,
      });
      return id;
    };
    const encerrado = await arquivo(fin, new Date(2026, 5, 10, 12));
    await arquivo(rh);
    await manager.save(ArquivoDepartment, { arquivoId: await arquivo(rh), departamentoId: fin });

    const dossie = async (departamentoId: string, campos: Partial<Dossie> = {}): Promise<string> =>
      (await manager.save(Dossie, { nome: 'Dossiê', departamentoId, dataAbertura: new Date(2026, 0, 2), ...campos })).id;
    const semClasse = await dossie(fin);
    await dossie(rh);
    const doEncerrado = await dossie(fin, { classeId: porEncerramento.classeId, arquivoId: encerrado });
    const aberto = await dossie(fin, { classeId: porEncerramento.classeId });

    for (const departamento_id of [fin, rh, null]) {
      const base = { departamento_id, criado_por: autor };
      await documento('avulso sem Classe', { ...base, nivel_acesso: 'RESTRITO' });
      await documento('sem Classe, público', base);
      await documento('vencido na véspera', { ...base, validade: '2026-12-18' });
      await documento('vale até hoje', { ...base, validade: '2026-12-19' });
      await documento('sigiloso', { ...base, nivel_acesso: 'SIGILOSO', validade: '2020-01-01' });
      await documento('na Lixeira', { ...base, excluido_em: new Date(), motivo_exclusao: 'x', validade: '2020-01-01' });
      await documento('apto', { ...base, ...classificado, data_documento: '2026-06-01' });
      await documento('apto, na Lixeira', {
        ...base, ...classificado, data_documento: '2026-06-01', excluido_em: new Date(), motivo_exclusao: 'x',
      });
      await documento('no prazo', { ...base, ...classificado, nivel_acesso: 'RESTRITO' });
      await documento('intermediária', { ...base, ...classificado, fase: 'INTERMEDIARIA', fase_desde: '2026-06-01', data_documento: '2026-01-01' });
      await documento('intermediária no prazo', { ...base, ...classificado, fase: 'INTERMEDIARIA' });
    }
    await documento('em Dossiê sem Classe', { dossie_id: semClasse });
    const porDossie = { temporalidade_id: porEncerramento.id, nivel_acesso: 'RESTRITO' };
    await documento('apto pelo Arquivo encerrado', { ...porDossie, dossie_id: doEncerrado });
    await documento('Dossiê aberto', { ...porDossie, dossie_id: aberto });
  }

  /** Um de cada estado do RH, também compartilhado com o Financeiro. */
  async function compartilhados(): Promise<void> {
    const { classeId, id } = await temporalidade('997.3');
    const classificado = { classe_id: classeId, temporalidade_id: id };
    const estados: Record<string, Record<string, unknown>> = {
      'sem Classe': {},
      vencido: { validade: '2020-01-01', nivel_acesso: 'RESTRITO' },
      apto: { ...classificado, data_documento: '2026-06-01', nivel_acesso: 'RESTRITO' },
      'aguardando destinação': { ...classificado, fase: 'INTERMEDIARIA', fase_desde: '2026-06-01', data_documento: '2026-01-01' },
      sigiloso: { nivel_acesso: 'SIGILOSO', validade: '2020-01-01' },
      'na Lixeira': { excluido_em: new Date(), motivo_exclusao: 'x' },
    };
    for (const [nome, campos] of Object.entries(estados)) {
      await documento(`compartilhado: ${nome}`, { departamento_id: rh, ...campos });
    }
    await manager.query(
      `INSERT INTO document_access_departments (document_id, departamento_id, tipo)
       SELECT id, $1, 'EDICAO' FROM documents WHERE nome LIKE 'compartilhado: %'`,
      [fin],
    );
  }

  /** O total da lista, que nunca diverge do que ela traz. */
  async function total(
    lista: Promise<{ readonly data: readonly unknown[]; readonly total: number }>,
  ): Promise<number> {
    const pagina = await lista;
    expect(pagina.data).toHaveLength(pagina.total);
    return pagina.total;
  }

  function indicadores(resumo: DashboardSummaryDto): Record<string, number> {
    const comuns = {
      arquivos: resumo.totalArquivos,
      documentos: resumo.totalDocumentos,
      vencidos: resumo.documentosVencidos,
    };
    return resumo.modoUso === MODO_USO.RED
      ? { ...comuns, confidenciais: resumo.documentosConfidenciais }
      : {
          ...comuns,
          faseCorrente: resumo.documentosPorFase.corrente,
          pendentes: resumo.itensPendentesClassificacao,
          aptos: resumo.documentosAptosTransferencia,
        };
  }

  /** O que os próprios itens da lista dizem: `chave` de cada um, com a sua contagem. */
  async function dosItens(
    quem: JwtPayload,
    departamentoId: string,
    chave: (documento: DocumentResponseDto) => string | null | undefined,
  ): Promise<Record<string, number>> {
    const { data } = await documents.findAll({ departamentoId, limit: 100 }, quem);
    const contagem: Record<string, number> = {};
    for (const item of data) {
      const nome = String(chave(documents.toResponseDto(item)) ?? 'nenhum');
      contagem[nome] = (contagem[nome] ?? 0) + 1;
    }
    return contagem;
  }

  const semZeros = (contagem: Record<string, number>): Record<string, number> =>
    Object.fromEntries(Object.entries(contagem).filter(([, total]) => total > 0));

  /** As mesmas consultas que cada tela faz ao ser aberta pelo atalho. */
  async function listas(quem: JwtPayload, departamentoId: string): Promise<Record<string, number>> {
    const limit = 100;
    const documentos = (filtro: DocumentQueryFilter): Promise<number> =>
      total(documents.findAll({ departamentoId, limit, ...filtro }, quem));
    const comuns = {
      arquivos: await total(arquivos.findAll({ departamentoId, limit }, quem)),
      documentos: await documentos({}),
      vencidos: await documentos({ validade: 'VENCIDOS' }),
    };
    if (modoUso === MODO_USO.RED) {
      return { ...comuns, confidenciais: await documentos({ nivelAcesso: ['RESTRITO', 'SIGILOSO'] }) };
    }
    return {
      ...comuns,
      faseCorrente: await documentos({ fase: DOCUMENT_FASE.CORRENTE }),
      pendentes:
        (await total(fila.listarDossies({ departamentoId, limit }, quem))) +
        (await total(fila.listarDocumentos({ departamentoId, incluirSemDepartamento: true, limit }, quem))),
      aptos: await documentos({ fase: DOCUMENT_FASE.CORRENTE, aptoTransferencia: true }),
    };
  }

  it.each([MODO_USO.GED, MODO_USO.RED])('should say in every indicator the total of the list it opens, in %s', async (modo) => {
    modoUso = modo;
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    await compartilhados();

    for (const [nome, quem] of pessoas) {
      for (const departamentoId of alcancados(nome)) {
        expect({ nome, ...indicadores(await dashboard.getSummary(quem, departamentoId)) }).toEqual({
          nome,
          ...(await listas(quem, departamentoId)),
        });
      }
    }
  });

  it('should count one shared with the Financeiro in its lists, and leave what is pending in it to the owner', async () => {
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    const quem = pessoas[2]?.[1] ?? usuario('');
    const antes = await dashboard.getSummary(quem, fin);
    await compartilhados();
    const depois = await dashboard.getSummary(quem, fin);
    if (antes.modoUso !== MODO_USO.GED || depois.modoUso !== MODO_USO.GED) throw new Error('esperava o resumo do GED');

    // Os 4 fora da Lixeira, sem o sigiloso, e deles 1 vencido e 3 em Fase Corrente.
    expect(depois.totalDocumentos).toBe(antes.totalDocumentos + 4);
    expect(depois.documentosVencidos).toBe(antes.documentosVencidos + 1);
    expect(depois.documentosPorFase.corrente).toBe(antes.documentosPorFase.corrente + 3);
    // Filas e prazos são só do dono: um item não fica pendente em dois lugares.
    expect(depois.itensPendentesClassificacao).toBe(antes.itensPendentesClassificacao);
    expect(depois.documentosAptosTransferencia).toBe(antes.documentosAptosTransferencia);
    expect(depois.documentosAguardandoDestinacao).toBe(antes.documentosAguardandoDestinacao);
  });

  it('should bring in each list of the departamento as many rows as its totals say, for each person', async () => {
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    await compartilhados();

    for (const [nome, quem] of pessoas) {
      for (const departamentoId of alcancados(nome)) {
        const filtro = { departamentoId };
        const pagina = { departamentoId, limit: 100 };
        const totais = {
          documentos: (await documents.indicadores(filtro, quem)).total,
          dossies: (await dossies.indicadores(filtro, quem)).total,
          arquivos: (await arquivos.indicadores(filtro, quem)).total,
        };
        expect({ nome, ...totais }).toEqual({
          nome,
          documentos: await total(documents.findAll(pagina, quem)),
          dossies: await total(dossies.findAll(pagina, quem)),
          arquivos: await total(arquivos.findAll(pagina, quem)),
        });
        const resumo = await dashboard.getSummary(quem, departamentoId);
        expect(resumo).toMatchObject({ totalDocumentos: totais.documentos, totalArquivos: totais.arquivos });
      }
    }
    // O Arquivo do RH compartilhado com o Financeiro está nos dois.
    const admin = usuario(ADMIN);
    expect((await arquivos.indicadores({ departamentoId: fin }, admin)).total).toBe(2);
    expect((await arquivos.indicadores({ departamentoId: rh }, admin)).total).toBe(2);
  });

  it('should count the known Acervo of the Financeiro', async () => {
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    const [admin, leitor, deSigilosos] = [pessoas[1], pessoas[2], pessoas[4]].map((nome) => nome?.[1]) as [
      JwtPayload, JwtPayload, JwtPayload,
    ];

    // Fila: 1 Dossiê + 4 avulsos do FIN + 4 sem departamento, sem os sigilosos.
    expect(indicadores(await dashboard.getSummary(admin, fin))).toEqual({
      arquivos: 2, documentos: 11, vencidos: 1, faseCorrente: 9, pendentes: 9, aptos: 2,
    });
    // Com o sigiloso do FIN, vencido e na fila; dos sem departamento, só os 3 públicos.
    expect(indicadores(await dashboard.getSummary(deSigilosos, fin))).toEqual({
      arquivos: 2, documentos: 12, vencidos: 2, faseCorrente: 10, pendentes: 9, aptos: 2,
    });
    // Sem os sigilosos; dos sem departamento, só os 3 públicos.
    expect(indicadores(await dashboard.getSummary(leitor, fin))).toEqual({
      arquivos: 2, documentos: 11, vencidos: 1, faseCorrente: 9, pendentes: 8, aptos: 2,
    });
    const resumo = await dashboard.getSummary(leitor, fin);
    expect(resumo).toMatchObject({ documentosAguardandoDestinacao: 1 });
  });

  it('should compose every chart of the GED with the items of the list, for each person', async () => {
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    await compartilhados();
    const semTemporalidade = await manager.save(Classe, { codigo: '997.8', nome: 'Sem Temporalidade' });
    await documento('Classe sem Temporalidade', { classe_id: semTemporalidade.id });
    const permanente = await temporalidade('997.9', { destinacao: DESTINACAO_FINAL.GUARDA_PERMANENTE });
    await documento('recolhido', {
      classe_id: permanente.classeId, temporalidade_id: permanente.id, fase: 'PERMANENTE', nivel_acesso: 'SIGILOSO',
    });

    for (const [nome, quem] of pessoas) {
      for (const departamentoId of alcancados(nome)) {
        const resumo = await dashboard.getSummary(quem, departamentoId);
        if (resumo.modoUso !== MODO_USO.GED) throw new Error('esperava o resumo do GED');
        const { documentosPorFase: fase, documentosPorDestinacaoFinal: destinacao, documentosPorClasse } = resumo;

        const classes = Object.fromEntries(documentosPorClasse.map(({ codigo, total: n }) => [codigo, n]));
        expect({ nome, ...semZeros({ ...classes, nenhum: resumo.documentosSemClasse }) }).toEqual({
          nome,
          ...(await dosItens(quem, departamentoId, (d) => d.classe?.codigo)),
        });
        for (const { classeId, total: n } of documentosPorClasse) {
          expect((await documents.findAll({ departamentoId, classeId, limit: 100 }, quem)).total).toBe(n);
        }
        expect(semZeros({
          CORRENTE: fase.corrente, INTERMEDIARIA: fase.intermediaria, PERMANENTE: fase.permanente,
        })).toEqual(await dosItens(quem, departamentoId, (d) => d.fase));
        const comDestinacao = destinacao.eliminacao + destinacao.guardaPermanente;
        expect(semZeros({
          ELIMINACAO: destinacao.eliminacao,
          GUARDA_PERMANENTE: destinacao.guardaPermanente,
          nenhum: resumo.totalDocumentos - comDestinacao,
        })).toEqual(await dosItens(quem, departamentoId, (d) => d.destinacao));
      }
    }
  });

  it('should count in a Classe the documents of its Dossiês, biggest first', async () => {
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    const resumo = await dashboard.getSummary(usuario(ADMIN), fin);

    expect(resumo).toMatchObject({
      documentosPorClasse: [
        { codigo: '997.1', nome: 'Classe 997.1', total: 4 },
        { codigo: '997.2', nome: 'Classe 997.2', total: 2 },
      ],
      // 4 avulsos, sem o sigiloso, e o que está em Dossiê sem Classe.
      documentosSemClasse: 5,
    });
  });

  it('should compose the charts of the RED with the items of the list, for each person', async () => {
    modoUso = MODO_USO.RED;
    aoRelogio('2026-12-19T22:30:00-03:00');
    await acervo();
    const tipo = async (nome: string): Promise<string> => (await manager.save(TipoDocumental, { nome })).id;
    const nota = await tipo('Nota de teste');
    const oficio = await tipo('Ofício de teste');
    await documento('nota', { tipo_documental_id: nota });
    await documento('nota sigilosa', { tipo_documental_id: nota, nivel_acesso: 'SIGILOSO' });
    await documento('nota na Lixeira', { tipo_documental_id: nota, excluido_em: new Date(), motivo_exclusao: 'x' });
    await documento('nota do RH', { tipo_documental_id: nota, departamento_id: rh, nivel_acesso: 'RESTRITO' });
    await documento('ofício', { tipo_documental_id: oficio });

    for (const [nome, quem] of pessoas) {
      for (const departamentoId of alcancados(nome)) {
        const resumo = await dashboard.getSummary(quem, departamentoId);
        if (resumo.modoUso !== MODO_USO.RED) throw new Error('esperava o resumo do RED');
        const tipos = Object.fromEntries(
          resumo.documentosPorTipoDocumental.map(({ nome, total: n }) => [nome, n]),
        );
        expect({ nome, ...semZeros({ ...tipos, nenhum: resumo.documentosSemTipoDocumental }) }).toEqual({
          nome,
          ...(await dosItens(quem, departamentoId, (d) => d.tipoDocumental?.nome)),
        });
        const { publico, restrito, sigiloso } = resumo.documentosPorNivelAcesso;
        expect(semZeros({ PUBLICO: publico, RESTRITO: restrito, SIGILOSO: sigiloso })).toEqual(
          await dosItens(quem, departamentoId, (d) => d.nivelAcesso),
        );
      }
    }
    expect(await dashboard.getSummary(pessoas[1]?.[1] ?? usuario(ADMIN), fin)).toMatchObject({
      documentosPorTipoDocumental: [
        { nome: 'Nota de teste', total: 1 },
        { nome: 'Ofício de teste', total: 1 },
      ],
      documentosSemTipoDocumental: 11,
    });
  });

  it('should measure the storage of the whole company, the same for every departamento and user', async () => {
    const usado = async (quem: JwtPayload, departamentoId: string): Promise<number> =>
      (await dashboard.getSummary(quem, departamentoId)).armazenamentoEmpresa.usadoBytes;
    const antes = await usado(usuario(ADMIN), fin);
    await documento('do FIN', { arquivo_tamanho: 1000 });
    await documento('do RH', { departamento_id: rh, nivel_acesso: 'SIGILOSO', arquivo_tamanho: 200 });
    // Na Lixeira o Conteúdo continua guardado.
    await documento('excluído', { excluido_em: new Date(), motivo_exclusao: 'x', arquivo_tamanho: 30 });

    for (const [nome, quem] of pessoas) {
      for (const departamentoId of alcancados(nome)) {
        expect(await usado(quem, departamentoId)).toBe(antes + 1230);
      }
    }
  });

  // O mês é o de São Paulo, qualquer que seja o fuso da sessão do banco: 30/11 às 22h30 ainda é
  // novembro, e 1º/07 à meia-noite já é o primeiro mês do gráfico.
  it.each(['UTC', 'America/Sao_Paulo'])('should count each document in its month of São Paulo, with the session in %s', async (fuso) => {
    await manager.query(`SET LOCAL TIME ZONE '${fuso}'`);
    const criadoEm = async (nome: string, instante: string): Promise<void> => {
      await documento(nome);
      await manager.query('UPDATE documents SET created_at = CAST($1 AS timestamptz) WHERE nome = $2', [instante, nome]);
    };
    await criadoEm('antes da janela', '2026-06-30T23:59:00-03:00');
    await criadoEm('primeiro da janela', '2026-07-01T00:00:00-03:00');
    await criadoEm('novembro à noite', '2026-11-30T22:30:00-03:00');
    await criadoEm('dezembro à noite', '2026-12-31T21:30:00-03:00');
    aoRelogio('2026-12-31T22:00:00-03:00');

    const { documentosCriadosPorMes } = await dashboard.getSummary(usuario(ADMIN), fin);

    expect(documentosCriadosPorMes).toEqual([
      { mes: '2026-07', total: 1 },
      { mes: '2026-08', total: 0 },
      { mes: '2026-09', total: 0 },
      { mes: '2026-10', total: 0 },
      { mes: '2026-11', total: 1 },
      { mes: '2026-12', total: 1 },
    ]);
  });

  // Vence à meia-noite UTC do dia, e o dia que não existe no mês de chegada passa ao seguinte.
  it.each([
    ['2026-01-31', '2026-03-02T23:59:59Z', 0],
    ['2026-01-31', '2026-03-03T00:00:00Z', 1],
    ['2026-06-10', '2026-07-09T23:59:59Z', 0],
    ['2026-06-10', '2026-07-10T00:00:00Z', 1],
  ])('should count and list as due what the item itself says: %s at %s', async (inicio, instante, esperado) => {
    const { id, classeId } = await temporalidade('997.3');
    const base = { classe_id: classeId, temporalidade_id: id };
    await documento('corrente', { ...base, data_documento: inicio });
    await documento('intermediária', { ...base, fase: 'INTERMEDIARIA', fase_desde: inicio, data_documento: '2025-01-01' });
    const admin = usuario(ADMIN);

    for (const fuso of ['UTC', 'America/Sao_Paulo']) {
      await manager.query(`SET LOCAL TIME ZONE '${fuso}'`);
      aoRelogio(instante);
      const { data } = await documents.findAll({ departamentoId: fin }, admin);
      const itens = data.map((d) => documents.toResponseDto(d));
      expect(itens.filter((d) => d.aptoTransferencia)).toHaveLength(esperado);
      expect(itens.filter((d) => d.aguardandoDestinacao)).toHaveLength(esperado);

      expect(await dashboard.getSummary(admin, fin)).toMatchObject({
        documentosAptosTransferencia: esperado,
        documentosAguardandoDestinacao: esperado,
      });
      expect((await documents.findAll({ departamentoId: fin, aptoTransferencia: true }, admin)).total).toBe(esperado);
      jest.useRealTimers();
    }
  });

  // Transferido antes do fim do prazo corrente (30/06 + 1 mês): o intermediário conta do fim dele.
  it.each([
    ['2026-08-29T23:59:59Z', 0],
    ['2026-08-30T00:00:00Z', 1],
  ])('should count the prazo intermediário from the end of the corrente when transferred early, at %s', async (instante, esperado) => {
    const { id, classeId } = await temporalidade('997.5');
    await documento('transferido cedo', {
      classe_id: classeId, temporalidade_id: id, data_documento: '2026-06-30', fase: 'INTERMEDIARIA', fase_desde: '2026-07-01',
    });
    const admin = usuario(ADMIN);
    aoRelogio(instante);

    const { data } = await documents.findAll({ departamentoId: fin }, admin);
    expect(data.map((d) => documents.toResponseDto(d).aguardandoDestinacao)).toEqual([esperado === 1]);
    expect(await dashboard.getSummary(admin, fin)).toMatchObject({ documentosAguardandoDestinacao: esperado });
  });

  // `arquivos.data_encerramento` guarda dia e hora; o prazo conta do dia que o próprio item usa.
  it.each([
    ['2026-07-10T12:00:00Z', 0],
    ['2026-07-11T00:00:00Z', 1],
  ])('should agree with the item when the Arquivo was closed at night, at %s', async (instante, esperado) => {
    const { id, classeId } = await temporalidade('997.4', { eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE });
    const arquivo = await manager.save(Arquivo, {
      nome: 'Encerrado à noite', codigo: 'TST-9100', ano: 2026, sequencia: 9100, dataAbertura: '2026-01-02',
      departamentoId: fin, dataEncerramento: new Date('2026-06-10T22:30:00-03:00'),
    });
    const dossie = await manager.save(Dossie, {
      nome: 'Dossiê', departamentoId: fin, dataAbertura: new Date(2026, 0, 2), classeId, arquivoId: arquivo.id,
    });
    await documento('do Arquivo encerrado', { dossie_id: dossie.id, temporalidade_id: id });
    const admin = usuario(ADMIN);
    aoRelogio(instante);

    const { data } = await documents.findAll({ departamentoId: fin }, admin);
    expect(data.map((d) => documents.toResponseDto(d).aptoTransferencia)).toEqual([esperado === 1]);
    expect((await documents.findAll({ departamentoId: fin, aptoTransferencia: true }, admin)).total).toBe(esperado);
    expect(await dashboard.getSummary(admin, fin)).toMatchObject({ documentosAptosTransferencia: esperado });
  });
});
