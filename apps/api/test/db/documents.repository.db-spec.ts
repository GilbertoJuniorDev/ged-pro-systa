import type { DataSource, QueryRunner } from 'typeorm';
import {
  Classe,
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  MODO_USO,
  NIVEL_ACESSO,
  ORIGEM_DOCUMENTO,
  ROLE,
  TipoDocumental,
  User,
} from '@ged/database';
import type { Role } from '@ged/database';
import { PERMISSOES_DO_DEPARTAMENTO, type DocumentosIndicadoresDto, type JwtPayload } from '@ged/types';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import type {
  ConsultaDeDocumentos,
  DocumentQueryFilter,
} from '@/modules/documents/interfaces/document-repository.interface';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { acessoDoToken } from '../fakes/acesso.fakes';
import { createTestDataSource } from './test-database';

type Quem = Pick<ConsultaDeDocumentos, 'acesso' | 'escopoDeEscrita'>;

const token = (sub: string, role: Role = ROLE.VIEWER): JwtPayload => ({ sub, email: 'x@teste.local', role });
const ADMINISTRADOR: Quem = {
  acesso: acessoDoToken(token(crypto.randomUUID(), ROLE.ADMIN)),
  escopoDeEscrita: null,
};

// Contra Postgres real: as relações carregadas pela listagem só aparecem executando a
// consulta (um fake em memória as devolve sempre). Cada teste é revertido.
describe('DocumentsRepository (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  beforeEach(async () => {
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
  });

  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  it('should load the Tipo documental of each Documento when listing', async () => {
    const { manager } = queryRunner;
    const tipo = await manager.save(TipoDocumental, { nome: 'Alvará de teste' });
    const documento = await manager.save(Document, {
      nome: 'Alvará 1',
      origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
      tipoDocumentalId: tipo.id,
      dataDocumento: new Date(),
      faseDesde: new Date(),
      numeroProtocolo: '2099/000001',
      arquivoNome: 'conteudo.pdf',
      arquivoChave: 'documentos/teste.pdf',
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 100,
    });

    const repository = new DocumentsRepository(manager.getRepository(Document));
    const { data } = await repository.findAll({ search: 'Alvará 1', ...ADMINISTRADOR });

    expect(data.map((d) => [d.id, d.tipoDocumental?.nome])).toEqual([
      [documento.id, 'Alvará de teste'],
    ]);
  });

  it('should load only the name of who protocolou, and nothing once the user is removed', async () => {
    const { manager } = queryRunner;
    const repository = new DocumentsRepository(manager.getRepository(Document));
    const salvarUsuario = (nome: string, isActive = true): Promise<User> =>
      manager.save(User, { name: nome, email: `${nome}@teste.local`, passwordHash: 'x', isActive });
    const ana = await salvarUsuario('Ana');
    const inativo = await salvarUsuario('Inativo', false);
    const excluido = await salvarUsuario('Excluído');
    for (const [indice, { id }] of [ana, inativo, excluido].entries()) {
      await manager.save(Document, {
        nome: `autoria-teste ${indice}`,
        criadoPor: id,
        dataDocumento: new Date(),
        faseDesde: new Date(),
        numeroProtocolo: `2099/20000${indice}`,
        arquivoNome: 'conteudo.pdf',
        arquivoChave: `documentos/autoria-${indice}.pdf`,
        arquivoMimeType: 'application/pdf',
        arquivoTamanho: 100,
      });
    }
    await manager.delete(User, excluido.id);

    const { data, total } = await repository.findAll({ search: 'autoria-teste', ...ADMINISTRADOR });

    expect(total).toBe(3);
    const autores = Object.fromEntries(data.map((d) => [d.nome, d.autor ? { ...d.autor } : null]));
    expect(autores).toEqual({
      'autoria-teste 0': { id: ana.id, name: 'Ana' },
      'autoria-teste 1': { id: inativo.id, name: 'Inativo' },
      'autoria-teste 2': null,
    });
  });

  it('should tell the names of the departamento and of who protocolou a Documento, and nothing else', async () => {
    const { manager } = queryRunner;
    const repository = new DocumentsRepository(manager.getRepository(Document));
    const departamento = await manager.save(Department, { nome: 'Inativo de teste', sigla: 'INAT', isActive: false });
    const autor = await manager.save(User, { name: 'Ana', email: 'nomes@teste.local', passwordHash: 'x' });
    const salvar = async (sequencia: number, campos: Partial<Document>): Promise<string> => {
      const { id } = await manager.save(Document, {
        nome: `nomes-teste ${sequencia}`,
        dataDocumento: new Date(),
        faseDesde: new Date(),
        numeroProtocolo: `2099/30000${sequencia}`,
        arquivoNome: 'conteudo.pdf',
        arquivoChave: `documentos/nomes-${sequencia}.pdf`,
        arquivoMimeType: 'application/pdf',
        arquivoTamanho: 100,
        ...campos,
      });
      return id;
    };
    const completo = await salvar(1, { departamentoId: departamento.id, criadoPor: autor.id });
    const semNada = await salvar(2, { departamentoId: null, criadoPor: null });

    expect(await repository.findNomes(completo)).toEqual({ departamentoNome: 'Inativo de teste', protocoladoPor: 'Ana' });
    expect(await repository.findNomes(semNada)).toEqual({ departamentoNome: null, protocoladoPor: null });
  });

  describe('Departamento ativo e documentos sem departamento', () => {
    let repository: DocumentsRepository;
    let fin: string;
    let rh: string;
    let autor: string;
    let outro: string;
    let leitor: string;
    let sequencia: number;

    async function documento(
      nome: string,
      campos: Partial<
        Pick<
          Document,
          | 'departamentoId'
          | 'criadoPor'
          | 'nivelAcesso'
          | 'excluidoEm'
          | 'motivoExclusao'
          | 'exclusaoSolicitadaEm'
          | 'motivoExclusaoSolicitada'
        >
      >,
    ): Promise<string> {
      sequencia += 1;
      const { id } = await queryRunner.manager.save(Document, {
        nome,
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        dataDocumento: new Date(),
        faseDesde: new Date(),
        numeroProtocolo: `2099/1${String(sequencia).padStart(5, '0')}`,
        arquivoNome: 'ativo-teste.pdf',
        arquivoChave: `documentos/ativo-${sequencia}.pdf`,
        arquivoMimeType: 'application/pdf',
        arquivoTamanho: 100,
        ...campos,
      });
      return id;
    }

    // Só ver, como nas listas; `alterando`, também o escopo de escrita, como na Lixeira.
    const vendo = (userId: string, deptos: readonly string[]): Quem => ({ acesso: acessoDoToken(token(userId), deptos) });
    const alterando = (userId: string, deptos: readonly string[]): Quem => ({
      ...vendo(userId, deptos),
      escopoDeEscrita: { userId, userDepartamentoIds: deptos },
    });

    /** Um Documento de cada tipo, todos com o mesmo estado (ex.: todos na Lixeira). */
    async function umDeCada(estado: Parameters<typeof documento>[1] = {}): Promise<void> {
      await documento('do FIN', { departamentoId: fin, criadoPor: outro, ...estado });
      await documento('do RH', { departamentoId: rh, criadoPor: outro, ...estado });
      const semDepto = { departamentoId: null, ...estado };
      await documento('sem depto do autor', { criadoPor: autor, ...semDepto });
      await documento('sem depto de outro', { criadoPor: outro, ...semDepto });
      await documento('sem depto público', {
        criadoPor: outro,
        nivelAcesso: NIVEL_ACESSO.PUBLICO,
        ...semDepto,
      });
      await documento('sem depto sigiloso', {
        criadoPor: autor,
        nivelAcesso: NIVEL_ACESSO.SIGILOSO,
        ...semDepto,
      });
    }

    async function nomes(filtro: ConsultaDeDocumentos): Promise<string[]> {
      const { data, total } = await repository.findAll({ search: 'ativo-teste', ...filtro });
      expect(total).toBe(data.length);
      return data.map((d) => d.nome).sort();
    }

    beforeEach(async () => {
      const { manager } = queryRunner;
      repository = new DocumentsRepository(manager.getRepository(Document));
      sequencia = 0;
      const salvarDepartamento = async (nome: string, sigla: string): Promise<string> =>
        (await manager.save(Department, { nome, sigla })).id;
      const salvarUsuario = async (email: string): Promise<string> =>
        (await manager.save(User, { name: email, email, passwordHash: 'x' })).id;
      fin = await salvarDepartamento('Financeiro de teste', 'TSTFIN');
      rh = await salvarDepartamento('RH de teste', 'TSTRH');
      autor = await salvarUsuario('autor@teste.local');
      outro = await salvarUsuario('outro@teste.local');
      leitor = await salvarUsuario('leitor@teste.local');

      await umDeCada();
    });

    // O sem depto sigiloso ninguém vê: não há quem esteja liberado.
    const SEM_DEPTO = ['sem depto de outro', 'sem depto do autor', 'sem depto público'];

    it('should leave documents without departamento out of the Departamento ativo by default', async () => {
      expect(await nomes({ departamentoId: fin, ...ADMINISTRADOR })).toEqual(['do FIN']);
    });

    it('should add every one of them, and no other departamento, for who accesses all of them', async () => {
      expect(
        await nomes({ departamentoId: fin, incluirSemDepartamento: true, ...ADMINISTRADOR }),
      ).toEqual(['do FIN', ...SEM_DEPTO]);
    });

    it.each([
      ['a linked user', () => ({ userId: outro, deptos: [fin] }), ['do FIN', 'sem depto de outro', 'sem depto público']],
      ['an unlinked user', () => ({ userId: outro, deptos: [] }), ['sem depto de outro', 'sem depto público']],
      ['the author', () => ({ userId: autor, deptos: [fin] }), ['do FIN', 'sem depto do autor', 'sem depto público']],
    ] as const)('should add only what %s can already see', async (_quem, usuario, esperado) => {
      const { userId, deptos } = usuario();
      const quem = vendo(userId, deptos);

      expect(await nomes({ departamentoId: fin, ...quem, incluirSemDepartamento: true })).toEqual(esperado);
      // Nada além do que a listagem sem filtro já mostrava a ele.
      const semFiltro = await nomes(quem);
      expect(esperado.filter((nome) => !semFiltro.includes(nome))).toEqual([]);
    });

    it('should offer a Sigiloso to be altered only to who is liberado, not to who has "Acessar sigilosos"', async () => {
      const naLixeira = { excluidoEm: new Date(), motivoExclusao: 'Duplicado' };
      const id = await documento('sigiloso do FIN', { departamentoId: fin, nivelAcesso: NIVEL_ACESSO.SIGILOSO, ...naLixeira });
      await queryRunner.manager.insert(DocumentAccessUser, { documentId: id, usuarioId: leitor });
      const deSigilosos = (userId: string): Quem => ({
        acesso: acessoDoToken(token(userId), [fin], PERMISSOES_DO_DEPARTAMENTO),
        escopoDeEscrita: { userId, userDepartamentoIds: [fin] },
      });

      expect(await nomes({ lixeira: true, ...alterando(leitor, [fin]) })).toEqual(['sigiloso do FIN']);
      expect(await nomes({ lixeira: true, ...deSigilosos(outro), escopoDeEscrita: undefined })).toEqual(['sigiloso do FIN']);
      expect(await nomes({ lixeira: true, ...deSigilosos(outro) })).toEqual([]);
      expect(await nomes({ lixeira: true, ...ADMINISTRADOR })).toEqual([]);
    });

    it('should filter the Lixeira by departamento', async () => {
      const naLixeira = { excluidoEm: new Date(), motivoExclusao: 'Duplicado' };
      await documento('excluído do FIN', { departamentoId: fin, ...naLixeira });
      await documento('excluído do RH', { departamentoId: rh, ...naLixeira });

      expect(await nomes({ lixeira: true, departamentoId: fin, ...ADMINISTRADOR })).toEqual([
        'excluído do FIN',
      ]);
    });

    // Lixeira e Exclusões pendentes mostram só o que o usuário pode alterar (sem
    // departamento, o autor); Classificar, tudo o que ele pode ver.
    const PEDIDO = { exclusaoSolicitadaEm: new Date(), motivoExclusaoSolicitada: 'Duplicado' };
    describe.each<
      [string, DocumentQueryFilter, typeof vendo, Parameters<typeof documento>[1] | null, readonly string[]]
    >([
      [
        'Lixeira',
        { lixeira: true },
        alterando,
        { excluidoEm: new Date(), motivoExclusao: 'Duplicado' },
        [],
      ],
      ['Exclusões pendentes', { exclusaoPendente: true }, alterando, PEDIDO, []],
      ['Classificar documentos', { semDossie: true, semClasse: true }, vendo, null, ['sem depto público']],
    ])('%s com incluirSemDepartamento', (_lista, lista, quem, estado, visiveisATodos) => {
      beforeEach(async () => {
        // Classificar usa os que o beforeEach de fora já criou, sem Classe.
        if (estado !== null) await umDeCada(estado);
      });

      it('should list every one of them for who accesses all the departamentos', async () => {
        const filtro = { ...lista, departamentoId: fin, ...ADMINISTRADOR };

        expect(await nomes({ ...filtro, incluirSemDepartamento: true })).toEqual([
          'do FIN',
          ...SEM_DEPTO,
        ]);
        expect(await nomes(filtro)).toEqual(['do FIN']);
      });

      it.each([
        ['a linked user', () => quem(leitor, [fin]), ['do FIN']],
        ['an unlinked user', () => quem(leitor, []), []],
        ['the author', () => quem(autor, []), ['sem depto do autor']],
      ] as const)('should list for %s only what the same list had without departamento', async (_quem, consulta, proprios) => {
        const filtro = { ...lista, ...consulta() };
        const esperado = [...proprios, ...visiveisATodos];

        expect(
          await nomes({ ...filtro, departamentoId: fin, incluirSemDepartamento: true }),
        ).toEqual(esperado);
        // Sem filtro de departamento era como a tela listava antes do Departamento ativo.
        expect(await nomes(filtro)).toEqual(esperado);
      });

      it('should count and page them with the others', async () => {
        const vistos: string[] = [];
        for (const page of [1, 2]) {
          const { data, total } = await repository.findAll({
            ...lista,
            search: 'ativo-teste',
            departamentoId: fin,
            incluirSemDepartamento: true,
            ...ADMINISTRADOR,
            page,
            limit: 3,
          });
          expect(total).toBe(4);
          expect(data).toHaveLength(page === 1 ? 3 : 1);
          vistos.push(...data.map((d) => d.nome));
        }
        expect(vistos.sort()).toEqual(['do FIN', ...SEM_DEPTO]);
      });
    });
  });

  // A lista, o total e cada indicador, pelo serviço, para cada papel: o número de um indicador é
  // sempre o total da lista que ele abre.
  describe('Indicadores e Validade', () => {
    const HOJE = '2026-12-19';
    let service: DocumentsService;
    let fin: string;
    let autor: string;
    let leitor: string;
    let deSigilosos: string;
    let dossieId: string;
    let classeId: string;
    let sequencia: number;

    const aoRelogio = (hora: string): void => {
      // Só o relógio: o driver do Postgres precisa dos timers de verdade.
      jest.useFakeTimers({
        now: new Date(`${HOJE}T${hora}:00-03:00`),
        doNotFake: [
          'nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout',
          'setInterval', 'clearInterval', 'queueMicrotask', 'performance', 'hrtime',
        ],
      });
    };

    async function documento(nome: string, campos: Record<string, unknown> = {}): Promise<void> {
      sequencia += 1;
      await queryRunner.manager.query(
        `INSERT INTO documents
           (nome, origem, nivel_acesso, data_documento, fase_desde, numero_protocolo, arquivo_nome,
            arquivo_chave, arquivo_mime_type, arquivo_tamanho, departamento_id, criado_por,
            validade, dossie_id, classe_id)
         VALUES ($1, 'NATO_DIGITAL', $2, '2026-01-01', '2026-01-01', $3, 'i.pdf', $4, 'application/pdf', 1,
            $5, $6, $7, $8, $9)`,
        [
          nome,
          campos['nivel'] ?? 'PUBLICO',
          `2098/${String(sequencia).padStart(6, '0')}`,
          `documentos/i-${sequencia}.pdf`,
          'departamento' in campos ? campos['departamento'] : fin,
          campos['autor'] ?? null,
          campos['validade'] ?? null,
          campos['dossie'] ?? null,
          campos['classe'] ?? null,
        ],
      );
    }

    const usuario = (role: Role, sub: string) => token(sub, role);

    beforeEach(async () => {
      const { manager } = queryRunner;
      sequencia = 0;
      fin = (await manager.save(Department, { nome: 'Indicadores', sigla: 'TSTIND' })).id;
      const salvar = async (email: string): Promise<string> =>
        (await manager.save(User, { name: email, email, passwordHash: 'x' })).id;
      autor = await salvar('autor-ind@teste.local');
      leitor = await salvar('leitor-ind@teste.local');
      deSigilosos = await salvar('sigilosos-ind@teste.local');
      classeId = (await manager.save(Classe, { codigo: '999.1', nome: 'Classe de teste' })).id;
      dossieId = (
        await manager.save(Dossie, {
          nome: 'Dossiê de teste',
          departamentoId: fin,
          classeId,
          dataAbertura: new Date(2026, 0, 2),
        })
      ).id;

      // Só o que lista e indicadores usam; as demais dependências não participam.
      const naoUsado = {} as never;
      service = new DocumentsService(
        new DocumentsRepository(manager.getRepository(Document)),
        naoUsado, naoUsado, naoUsado, naoUsado,
        manager.getRepository(DocumentAccessDepartment),
        manager.getRepository(DocumentAccessUser),
        naoUsado, naoUsado, naoUsado,
        { permite: (modos: readonly string[]) => Promise.resolve(modos.includes(MODO_USO.GED)) } as never,
        naoUsado,
        {
          acesso: (quem: JwtPayload) =>
            Promise.resolve(
              quem.sub === deSigilosos
                ? acessoDoToken(quem, [fin], PERMISSOES_DO_DEPARTAMENTO)
                : acessoDoToken(quem, quem.role === ROLE.VIEWER && quem.sub === leitor ? [fin] : []),
            ),
        } as never,
      );

      await documento('véspera', { validade: '2026-12-18' });
      await documento('no dia', { validade: HOJE, nivel: 'RESTRITO', dossie: dossieId });
      await documento('amanhã', { validade: '2026-12-20' });
      await documento('sem validade', { nivel: 'SIGILOSO', classe: classeId });
      await documento('restrito vencido', { validade: '2020-01-01', nivel: 'RESTRITO' });
      await documento('sem depto do autor', { departamento: null, autor, nivel: 'RESTRITO', validade: '2020-01-01' });
      await documento('sem depto público', { departamento: null });
    });

    afterEach(() => jest.useRealTimers());

    it.each(['09:00', '22:30'])('should expire only after the day itself, at %s in São Paulo', async (hora) => {
      aoRelogio(hora);
      const nomes = async (validade: 'VALIDOS' | 'VENCIDOS'): Promise<string[]> =>
        (await service.findAll({ departamentoId: fin, validade }, usuario(ROLE.VIEWER, deSigilosos))).data
          .map((d) => d.nome)
          .sort();

      expect(await nomes('VENCIDOS')).toEqual(['restrito vencido', 'véspera']);
      expect(await nomes('VALIDOS')).toEqual(['amanhã', 'no dia', 'sem validade']);
    });

    it('should mark in each listed item the same thing the filter selects', async () => {
      aoRelogio('22:30');
      for (const validade of ['VALIDOS', 'VENCIDOS'] as const) {
        const { data } = await service.findAll({ departamentoId: fin, validade }, usuario(ROLE.VIEWER, deSigilosos));
        expect(data.map((d) => service.toResponseDto(d).vencido)).toEqual(data.map(() => validade === 'VENCIDOS'));
      }
    });

    const DOCUMENTOS = () => ({ departamentoId: fin });
    const AVULSOS = () => ({ departamentoId: fin, semDossie: true, incluirSemDepartamento: true });
    const PAPEIS = [
      ['SUPER_ADMIN', () => usuario(ROLE.SUPER_ADMIN, leitor)],
      ['ADMIN', () => usuario(ROLE.ADMIN, leitor)],
      ['VIEWER do departamento', () => usuario(ROLE.VIEWER, leitor)],
      ['VIEWER com "Acessar sigilosos"', () => usuario(ROLE.VIEWER, deSigilosos)],
      ['VIEWER sem vínculo, autor', () => usuario(ROLE.VIEWER, autor)],
    ] as const;
    const ESPERADO: Record<string, readonly [documentos: string, avulsos: string]> = {
      // total/válidos/vencidos/confidenciais
      SUPER_ADMIN: ['4/2/2/2', '5/2/3/2'],
      ADMIN: ['4/2/2/2', '5/2/3/2'],
      'VIEWER com "Acessar sigilosos"': ['5/3/2/3', '5/3/2/2'],
      'VIEWER do departamento': ['4/2/2/2', '4/2/2/1'],
      'VIEWER sem vínculo, autor': ['2/1/1/0', '4/2/2/1'],
    };

    const FILTROS = () =>
      [
        {},
        { search: 'sem' },
        { dossieId },
        { classeId },
        { fase: 'CORRENTE' },
        { nivelAcesso: ['RESTRITO'] },
        { validade: 'VENCIDOS' },
        { validade: 'VALIDOS', nivelAcesso: ['RESTRITO', 'SIGILOSO'] },
      ] as const satisfies readonly DocumentQueryFilter[];

    it.each(PAPEIS)('should match the lists each indicator opens, for %s', async (papel, quem) => {
      aoRelogio('22:30');
      const resumo = ({ total, validos, vencidos, confidenciais }: DocumentosIndicadoresDto): string =>
        [total, validos, vencidos, confidenciais].join('/');

      for (const [indice, base] of [DOCUMENTOS(), AVULSOS()].entries()) {
        expect(resumo(await service.indicadores(base, quem()))).toBe(ESPERADO[papel]?.[indice]);

        for (const extra of FILTROS()) {
          if ('dossieId' in extra && indice === 1) continue; // avulso não tem Dossiê
          const filtro: DocumentQueryFilter = { ...base, ...extra };
          const totalDaLista = async (troca: DocumentQueryFilter): Promise<number> => {
            const { total, data } = await service.findAll({ ...filtro, ...troca, limit: 100 }, quem());
            expect(data).toHaveLength(total);
            return total;
          };
          const indicadores = await service.indicadores(filtro, quem());

          expect({ extra, ...indicadores }).toEqual({
            extra,
            total: await totalDaLista({ validade: undefined }),
            validos: await totalDaLista({ validade: 'VALIDOS' }),
            vencidos: await totalDaLista({ validade: 'VENCIDOS' }),
            confidenciais: await totalDaLista({ nivelAcesso: ['RESTRITO', 'SIGILOSO'] }),
            usaClasse: indicadores.usaClasse,
          });
          // O total da lista é o mesmo em qualquer página.
          const pagina2 = await service.findAll({ ...filtro, page: 2, limit: 1 }, quem());
          expect(pagina2.total).toBe(await totalDaLista({}));
        }
      }
    });

    it('should list only Dossiês with Classe when asked to', async () => {
      const { manager } = queryRunner;
      await manager.save(Dossie, { nome: 'Sem Classe', departamentoId: fin, dataAbertura: new Date(2026, 0, 2) });
      const dossies = new DossiesRepository(manager.getRepository(Dossie), manager.getRepository(Document));

      expect((await dossies.findAll({ departamentoId: fin })).total).toBe(2);
      const { data } = await dossies.findAll({ departamentoId: fin, comClasse: true });
      expect(data.map((d) => d.nome)).toEqual(['Dossiê de teste']);
    });

    it('should tell that Classe is used by what the user can see, whatever the other filters', async () => {
      const usa = async (filtro: DocumentQueryFilter, quem = usuario(ROLE.VIEWER, deSigilosos)): Promise<boolean> =>
        (await service.indicadores(filtro, quem)).usaClasse;

      expect(await usa(DOCUMENTOS())).toBe(true);
      expect(await usa({ ...DOCUMENTOS(), search: 'véspera' })).toBe(true);
      expect(await usa(AVULSOS())).toBe(true);
      // O único avulso com Classe é Sigiloso, sem liberação para ninguém; no Dossiê, há outro.
      expect(await usa(AVULSOS(), usuario(ROLE.VIEWER, leitor))).toBe(false);
      expect(await usa(AVULSOS(), usuario(ROLE.ADMIN, autor))).toBe(false);
      expect(await usa(DOCUMENTOS(), usuario(ROLE.VIEWER, leitor))).toBe(true);
    });
  });
});
