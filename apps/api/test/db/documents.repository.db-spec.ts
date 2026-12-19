import type { DataSource, QueryRunner } from 'typeorm';
import { Department, Document, NIVEL_ACESSO, ORIGEM_DOCUMENTO, TipoDocumental, User } from '@ged/database';
import type { DocumentQueryFilter } from '@/modules/documents/interfaces/document-repository.interface';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { createTestDataSource } from './test-database';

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
    const { data } = await repository.findAll({ search: 'Alvará 1' });

    expect(data.map((d) => [d.id, d.tipoDocumental?.nome])).toEqual([
      [documento.id, 'Alvará de teste'],
    ]);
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
    ): Promise<void> {
      sequencia += 1;
      await queryRunner.manager.save(Document, {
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
    }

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

    async function nomes(filtro: DocumentQueryFilter): Promise<string[]> {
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

    const SEM_DEPTO = ['sem depto de outro', 'sem depto do autor', 'sem depto público', 'sem depto sigiloso'];

    it('should leave documents without departamento out of the Departamento ativo by default', async () => {
      expect(await nomes({ departamentoId: fin, accessScope: null })).toEqual(['do FIN']);
    });

    it('should add every one of them, and no other departamento, for SUPER_ADMIN and ADMIN', async () => {
      expect(
        await nomes({ departamentoId: fin, incluirSemDepartamento: true, accessScope: null }),
      ).toEqual(['do FIN', ...SEM_DEPTO]);
    });

    it.each([
      ['a linked user', () => ({ userId: outro, deptos: [fin] }), ['do FIN', 'sem depto de outro', 'sem depto público']],
      ['an unlinked user', () => ({ userId: outro, deptos: [] }), ['sem depto de outro', 'sem depto público']],
      ['the author', () => ({ userId: autor, deptos: [fin] }), ['do FIN', 'sem depto do autor', 'sem depto público']],
    ] as const)('should add only what %s can already see', async (_quem, usuario, esperado) => {
      const { userId, deptos } = usuario();

      const filtro = { departamentoId: fin, accessScope: { userId, userDepartamentoIds: [...deptos] } };

      expect(await nomes({ ...filtro, incluirSemDepartamento: true })).toEqual(esperado);
      // Nada além do que a listagem sem filtro já mostrava a ele.
      const semFiltro = await nomes({ accessScope: filtro.accessScope });
      expect(esperado.filter((nome) => !semFiltro.includes(nome))).toEqual([]);
    });

    it('should filter the Lixeira by departamento', async () => {
      const naLixeira = { excluidoEm: new Date(), motivoExclusao: 'Duplicado' };
      await documento('excluído do FIN', { departamentoId: fin, ...naLixeira });
      await documento('excluído do RH', { departamentoId: rh, ...naLixeira });

      expect(await nomes({ lixeira: true, departamentoId: fin, accessScope: null })).toEqual([
        'excluído do FIN',
      ]);
    });

    // Lixeira e Exclusões pendentes mostram só o que o usuário pode alterar (sem
    // departamento, o autor); Classificar, tudo o que ele pode ver.
    const PEDIDO = { exclusaoSolicitadaEm: new Date(), motivoExclusaoSolicitada: 'Duplicado' };
    describe.each<[string, DocumentQueryFilter, Parameters<typeof documento>[1] | null, readonly string[]]>([
      [
        'Lixeira',
        { lixeira: true, somenteAlteraveis: true },
        { excluidoEm: new Date(), motivoExclusao: 'Duplicado' },
        [],
      ],
      ['Exclusões pendentes', { exclusaoPendente: true, somenteAlteraveis: true }, PEDIDO, []],
      ['Classificar documentos', { semDossie: true, semClasse: true }, null, ['sem depto público']],
    ])('%s com incluirSemDepartamento', (_lista, lista, estado, visiveisATodos) => {
      beforeEach(async () => {
        // Classificar usa os que o beforeEach de fora já criou, sem Classe.
        if (estado !== null) await umDeCada(estado);
      });

      it('should list every one of them for SUPER_ADMIN and ADMIN', async () => {
        const filtro = { ...lista, departamentoId: fin, accessScope: null };

        expect(await nomes({ ...filtro, incluirSemDepartamento: true })).toEqual([
          'do FIN',
          ...SEM_DEPTO,
        ]);
        expect(await nomes(filtro)).toEqual(['do FIN']);
      });

      it.each([
        ['a linked user', () => ({ userId: leitor, userDepartamentoIds: [fin] }), ['do FIN']],
        ['an unlinked user', () => ({ userId: leitor, userDepartamentoIds: [] }), []],
        ['the author', () => ({ userId: autor, userDepartamentoIds: [] }), ['sem depto do autor']],
      ] as const)('should list for %s only what the same list had without departamento', async (_quem, escopo, proprios) => {
        const filtro = { ...lista, accessScope: escopo() };
        const esperado = [...proprios, ...visiveisATodos];

        expect(
          await nomes({ ...filtro, departamentoId: fin, incluirSemDepartamento: true }),
        ).toEqual(esperado);
        // Sem filtro de departamento era como a tela listava antes do Departamento ativo.
        expect(await nomes(filtro)).toEqual(esperado);
      });

      it('should count and page them with the others', async () => {
        const vistos: string[] = [];
        for (const page of [1, 2, 3]) {
          const { data, total } = await repository.findAll({
            ...lista,
            search: 'ativo-teste',
            departamentoId: fin,
            incluirSemDepartamento: true,
            accessScope: null,
            page,
            limit: 2,
          });
          expect(total).toBe(5);
          expect(data).toHaveLength(page === 3 ? 1 : 2);
          vistos.push(...data.map((d) => d.nome));
        }
        expect(vistos.sort()).toEqual(['do FIN', ...SEM_DEPTO]);
      });
    });
  });
});
