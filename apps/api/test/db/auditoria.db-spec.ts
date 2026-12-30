import { randomUUID } from 'node:crypto';
import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { AuditLog, Document, DocumentAccessDepartment, DocumentAccessUser } from '@ged/database';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { AuditLogsController } from '@/modules/audit-logs/audit-logs.controller';
import { AuditLogsRepository } from '@/modules/audit-logs/audit-logs.repository';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import type { QueryAuditLogDto } from '@/modules/audit-logs/dto/query-audit-log.dto';
import { PessoasNaAuditoria } from '@/modules/audit-logs/pessoas-na-auditoria';
import { SigilososNaAuditoria } from '@/modules/audit-logs/sigilosos-na-auditoria';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoDocumento,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';
import { gravarPessoasDoGabarito, tokenDaPessoa } from './pessoas-do-gabarito';
import { createTestDataSource } from './test-database';

// A consulta da Auditoria contra Postgres real: o que se busca, filtra, ordena, conta e oculta. Quem chega
// até ela está em `auditoria-sigilosos.integration.spec.ts`.
describe('Auditoria com Documentos Sigilosos (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let controller: AuditLogsController;

  // Só este arquivo registra em nome dela, então o filtro por usuário isola os registros de cada teste.
  const AUTOR = idDaPessoa('gestor no dono');
  const ATIVAS = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);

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
    await gravarPessoasDoGabarito(manager);
    controller = new AuditLogsController(
      new AuditLogsService(new AuditLogsRepository(manager.getRepository(AuditLog))),
      new SigilososNaAuditoria({ manager } as never, new ContaAtualService({ manager } as never)),
      new PessoasNaAuditoria({ manager } as never),
    );
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  let protocolos = 0;
  type DadosDoDocumento = Partial<Pick<Document, 'id' | 'nome' | 'nivelAcesso' | 'departamentoId' | 'criadoPor'>>;
  const documento = async (dados: DadosDoDocumento = {}): Promise<string> => {
    const id = dados.id ?? randomUUID();
    await manager.insert(Document, {
      nome: 'Documento', nivelAcesso: 'SIGILOSO', departamentoId: DEPARTAMENTOS.dono, origem: 'NATO_DIGITAL',
      dataDocumento: new Date(), faseDesde: new Date(), numeroProtocolo: `2095/${String(++protocolos).padStart(6, '0')}`,
      arquivoNome: 'd.pdf', arquivoChave: `documentos/auditoria-${id}.pdf`, arquivoMimeType: 'application/pdf',
      arquivoTamanho: 1, ...dados, id,
    });
    return id;
  };
  const registrar = (entidadeId: string | null, dados: Partial<AuditLog> = {}): Promise<AuditLog> =>
    manager.save(AuditLog, {
      usuarioId: AUTOR, acao: 'ATUALIZAR_DOCUMENTO', entidade: 'Document', entidadeId,
      dadosNovos: { nome: `Oculto ${entidadeId}` }, ...dados,
    });
  const consultar = (quem: NomeDaPessoa, busca: QueryAuditLogDto = {}) =>
    controller.findAll({ usuarioId: AUTOR, ...busca }, tokenDaPessoa(quem));

  it('should hide from each person the Sigilosos that person cannot open, and nothing else', async () => {
    const casoDe = new Map<string, (typeof CASOS)[number]>();
    for (const caso of CASOS) {
      const id = await documento({
        id: idDoDocumento(caso), nivelAcesso: caso.nivel, criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
        departamentoId: caso.departamento && DEPARTAMENTOS[caso.departamento],
      });
      if (caso.adicional) {
        await manager.insert(DocumentAccessDepartment, {
          documentId: id, departamentoId: DEPARTAMENTOS.adicional, tipo: caso.adicional,
        });
      }
      for (const liberada of caso.liberadas ?? []) {
        await manager.insert(DocumentAccessUser, { documentId: id, usuarioId: idDaPessoa(liberada) });
      }
      casoDe.set((await registrar(id)).id, caso);
    }

    for (const nome of ATIVAS) {
      const { data, total } = await consultar(nome, { limit: 100 });
      expect(total).toBe(CASOS.length);
      for (const { id, itemSigiloso, entidadeId, dadosNovos } of data) {
        const caso = casoDe.get(id);
        if (!caso) throw new Error(`Registro inesperado: ${id}`);
        const oculto = caso.nivel === 'SIGILOSO' && !caso.veem.includes(nome);
        const documentId = idDoDocumento(caso);
        expect([nome, caso.documento, { itemSigiloso, entidadeId, dadosNovos }]).toEqual([
          nome,
          caso.documento,
          oculto
            ? { itemSigiloso: true, entidadeId: null, dadosNovos: null }
            : { itemSigiloso: false, entidadeId: documentId, dadosNovos: { nome: `Oculto ${documentId}` } },
        ]);
      }
    }
  });

  it('should follow what the Auditoria kept of a Documento that no longer exists', async () => {
    const [aberto, foiSigiloso, semNivel, comIdAntigo] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const registros: [string, Partial<AuditLog>, boolean][] = [
      [aberto, { nivelAcesso: 'RESTRITO' }, false],
      [foiSigiloso, { nivelAcesso: 'RESTRITO' }, true],
      [foiSigiloso, { dadosAnteriores: { nivelAcesso: 'RESTRITO' }, dadosNovos: { nivelAcesso: 'SIGILOSO' } }, true],
      [foiSigiloso, { acao: 'PURGAR_DOCUMENTO', nivelAcesso: 'PUBLICO' }, true],
      [semNivel, {}, true],
      [comIdAntigo.toUpperCase(), { dadosNovos: { confidencialidade: 'CONFIDENCIAL' } }, true],
      [comIdAntigo, { nivelAcesso: 'PUBLICO' }, true],
    ];
    const rotulo = new Map<string, number>();
    for (const [i, [id, dados]] of registros.entries()) rotulo.set((await registrar(id, dados)).id, i);

    for (const quem of ['auditor', 'Super Admin'] as const) {
      // Uma linha por página: o registro que diz Sigiloso não está nela.
      const lidos: unknown[] = [];
      for (let page = 1; page <= registros.length; page++) {
        const { data } = await consultar(quem, { page, limit: 1 });
        lidos.push(...data.map(({ id, itemSigiloso }) => [rotulo.get(id), itemSigiloso]));
      }
      expect(lidos.sort()).toEqual(registros.map(([, , oculto], i) => [i, oculto]));
    }
  });

  describe('com registros ocultos no meio dos outros', () => {
    let sigiloso: string;
    beforeEach(async () => {
      sigiloso = await documento({ nome: 'Sindicancia-Oculta' });
      const restrito = await documento({ nivelAcesso: 'RESTRITO' });
      await manager.insert(DocumentAccessUser, { documentId: sigiloso, usuarioId: idDaPessoa('Super Admin') });
      // Todos no mesmo instante, como os de um lote.
      const createdAt = new Date('2026-12-01T10:00:00Z');
      for (let i = 0; i < 11; i++) {
        await registrar(i % 2 ? sigiloso : restrito, {
          createdAt, acao: i % 3 ? 'ATUALIZAR_DOCUMENTO' : 'EXCLUIR_DOCUMENTO', dadosNovos: { nome: 'Sindicancia-Oculta' },
        });
      }
    });

    it('should give the same rows, order and total to who opens them and to who does not', async () => {
      const buscas: QueryAuditLogDto[] = [
        {}, { limit: 4 }, { limit: 4, page: 2 }, { limit: 4, page: 3 }, { limit: 4, page: 4 },
        { acao: 'excluir' }, { entidade: 'Document', limit: 3 }, { acao: 'ATUALIZAR', page: 2, limit: 5 },
      ];
      for (const busca of buscas) {
        const [ve, naoVe] = [await consultar('Super Admin', busca), await consultar('auditor', busca)];
        const forma = ({ data, total, page, limit }: typeof ve) => ({ ids: data.map(({ id }) => id), total, page, limit });
        expect([busca, forma(naoVe)]).toEqual([busca, forma(ve)]);
        expect(ve.data.filter(({ itemSigiloso }) => itemSigiloso)).toEqual([]);
      }
    });

    it('should count each row the person gets, and give each one once, page after page', async () => {
      const ids: string[] = [];
      for (const page of [1, 2, 3]) {
        const { data, total } = await consultar('auditor', { page, limit: 4 });
        expect(total).toBe(11);
        ids.push(...data.map(({ id }) => id));
      }
      expect(new Set(ids).size).toBe(11);
      const { data } = await consultar('auditor');
      expect(data.filter(({ itemSigiloso }) => itemSigiloso)).toHaveLength(5);
    });

    it('should find nothing by what is hidden, as by what does not exist', async () => {
      const nada = await consultar('auditor', { acao: 'nada-com-este-nome' });
      expect([nada.data, nada.total]).toEqual([[], 0]);
      for (const valor of ['Sindicancia-Oculta', sigiloso, 'SIGILOSO']) {
        expect(await consultar('auditor', { acao: valor })).toEqual(nada);
        expect(await consultar('auditor', { entidade: valor })).toEqual(nada);
      }
      expect(await consultar('auditor', { usuarioId: sigiloso })).toEqual(nada);
      const { data } = await consultar('auditor');
      const ocultos = JSON.stringify(data.filter(({ itemSigiloso }) => itemSigiloso));
      expect(ocultos).not.toMatch(new RegExp(`Sindicancia-Oculta|${sigiloso}`, 'i'));
    });
  });

  it('should name who acted and the affected person, also of a deleted account, with one read more for it', async () => {
    const [ativa, excluida, semNome] = [idDaPessoa('consulta no dono'), randomUUID(), randomUUID()];
    const daPessoa = (id: string, dados: Partial<AuditLog>) =>
      registrar(id, { entidade: 'User', acao: 'CONCEDER_PERFIL', dadosNovos: { perfil: 'Consulta' }, ...dados });
    await daPessoa(ativa, {});
    await daPessoa(excluida, {});
    await daPessoa(semNome, {});
    // Fora da página pedida.
    await registrar(excluida, {
      entidade: 'User', acao: 'DELETAR_USUARIO', dadosAnteriores: { name: 'Bia Souza' }, dadosNovos: null, createdAt: new Date('2025-01-01'),
    });

    const query = jest.spyOn(queryRunner, 'query');
    const { data } = await consultar('auditor', { acao: 'CONCEDER_PERFIL' });
    expect(Object.fromEntries(data.map(({ entidadeId, usuarioNome, pessoaNome }) => [entidadeId, [usuarioNome, pessoaNome]]))).toEqual({
      [ativa]: ['gestor no dono', 'consulta no dono'],
      [excluida]: ['gestor no dono', 'Bia Souza'],
      [semNome]: ['gestor no dono', null],
    });
    expect(query.mock.calls.filter(([sql]) => /"entidade_id" IN/.test(sql))).toHaveLength(1);
  });

  it('should make the same few reads for one record or a hundred, and find the others by the index', async () => {
    // Numa tabela pequena o Postgres prefere lê-la inteira.
    await manager.query(
      `INSERT INTO "audit_logs" ("acao", "entidade", "entidade_id", "dados_novos")
       SELECT 'ATUALIZAR_DOCUMENTO', 'Document', gen_random_uuid()::text, '{"nivelAcesso":"RESTRITO"}'::jsonb
       FROM generate_series(1, 200000)`,
    );
    for (let i = 0; i < 50; i++) {
      // Um que existe e um que não existe mais, em qualquer página.
      const dados = { nivelAcesso: i % 2 ? 'SIGILOSO' : 'RESTRITO', createdAt: new Date(2026, 0, 1, 0, i) } as const;
      await registrar(await documento({ nivelAcesso: dados.nivelAcesso }), dados);
      await registrar(randomUUID(), dados);
    }
    await manager.query('ANALYZE "audit_logs"');

    const query = jest.spyOn(queryRunner, 'query');
    const leituras = async (limit: number) => {
      query.mockClear();
      const { data, total } = await consultar('auditor', { limit });
      expect([data.length, total]).toEqual([limit, 100]);
      return query.mock.calls.map(([sql, parametros]) => ({ sql, parametros }));
    };
    const [deDuas, deCem] = [await leituras(2), await leituras(100)];
    expect(deCem.length).toBe(deDuas.length);

    const dosQueNaoExistem = deCem.filter(({ sql }) => /FROM "audit_logs"/.test(sql) && /"entidade_id" IN/.test(sql));
    expect(dosQueNaoExistem).toHaveLength(1);
    for (const { sql, parametros } of dosQueNaoExistem) {
      const plano = JSON.stringify(await manager.query(`EXPLAIN ${sql}`, parametros));
      expect([plano.includes('IDX_audit_logs_entidade_id'), plano.includes('Seq Scan')]).toEqual([true, false]);
    }
  });
});
