import type { DataSource } from 'typeorm';
import { PERFIL_PRONTO } from '@ged/types';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Gestão documental, contra Postgres real e em bancos próprios: uma instalação nova e uma com dados.

const MIGRATION = 'GestaoDocumental1782951100000';
/** Logo depois dela: deixa a deste teste por último, para o revert. */
const SEGUINTE = 'Seguinte1782951100001';
const TABELAS = [
  'ato_itens', 'atos', 'avaliacoes', 'comissao_membros', 'envios_para_avaliacao', 'gestao_sequencias',
  'listagem_documentos', 'listagem_itens', 'listagens_eliminacao',
];

const tabelas = async (dataSource: DataSource): Promise<string[]> =>
  (
    await dataSource.query<{ nome: string }[]>(
      `SELECT table_name AS nome FROM information_schema.tables WHERE table_name = ANY($1) ORDER BY 1`,
      [TABELAS],
    )
  ).map(({ nome }) => nome);

const permissoes = async (dataSource: DataSource): Promise<Record<string, string[]>> =>
  Object.fromEntries(
    (await dataSource.query<{ id: string; permissoes: string[] }[]>('SELECT id, permissoes FROM perfis')).map((p) => [
      p.id,
      p.permissoes,
    ]),
  );

async function inserir(dataSource: DataSource, sql: string, parametros: unknown[] = []): Promise<string> {
  const [{ id }] = await dataSource.query<{ id: string }[]>(`${sql} RETURNING "id"`, parametros);
  return id;
}

describe('Migration da Gestão documental (Postgres)', () => {
  let banco: EmptyDatabase;

  afterEach(async () => {
    await banco.destroy();
  });

  it('should create everything on a new installation and give only the Gestor documental the permission to assemble', async () => {
    banco = await createEmptyDatabase('gestao_vazio');
    await banco.migrar(MIGRATION);
    const antes = await permissoes(banco.dataSource);

    await banco.migrar();

    expect(await tabelas(banco.dataSource)).toEqual(TABELAS);
    const gestor = PERFIL_PRONTO.GESTOR_DOCUMENTAL;
    expect(await permissoes(banco.dataSource)).toEqual({ ...antes, [gestor]: [...antes[gestor], 'MONTAR_ELIMINACAO'] });
  });

  it('should keep the data of an installation in use, and give it back on revert', async () => {
    banco = await createEmptyDatabase('gestao_dados');
    const { dataSource } = banco;
    await banco.migrar(MIGRATION);
    // O Gestor desta empresa tem outro nome e outras permissões; um perfil próprio usa o nome antigo.
    await dataSource.query(`UPDATE perfis SET nome = 'Arquivista', permissoes = '{VISUALIZAR,CLASSIFICAR}' WHERE id = $1`, [
      PERFIL_PRONTO.GESTOR_DOCUMENTAL,
    ]);
    const homonimo = await inserir(
      dataSource,
      `INSERT INTO perfis (nome, escopo, permissoes) VALUES ('Gestor documental', 'DEPARTAMENTO', '{VISUALIZAR}')`,
    );
    await dataSource.query(`INSERT INTO company (cnpj, razao_social) VALUES ('11222333000181', 'Empresa')`);
    const fin = await inserir(dataSource, `INSERT INTO departments (nome, sigla) VALUES ('Fin', 'FIN')`);
    const documento = await inserir(
      dataSource,
      `INSERT INTO documents (nome, departamento_id, fase, fase_desde, data_documento, numero_protocolo,
         arquivo_nome, arquivo_chave, arquivo_mime_type, arquivo_tamanho)
       VALUES ('Antigo', $1, 'PERMANENTE', '2020-01-01', '2010-01-01', '2020/000001', 'a.pdf', 'c', 'application/pdf', 1)`,
      [fin],
    );
    const lerDocumento = () => dataSource.query('SELECT * FROM documents WHERE id = $1', [documento]);
    const documentoAntes = await lerDocumento();

    await banco.migrar(SEGUINTE);

    expect(await dataSource.query('SELECT edital_obrigatorio, edital_prazo_dias FROM company')).toEqual([
      { edital_obrigatorio: true, edital_prazo_dias: 30 },
    ]);
    expect(await lerDocumento()).toEqual(documentoAntes);
    expect(await permissoes(dataSource)).toMatchObject({
      [PERFIL_PRONTO.GESTOR_DOCUMENTAL]: ['VISUALIZAR', 'CLASSIFICAR', 'MONTAR_ELIMINACAO'],
      [homonimo]: ['VISUALIZAR'],
    });

    await dataSource.undoLastMigration();

    expect(await tabelas(dataSource)).toEqual([]);
    expect(await lerDocumento()).toEqual(documentoAntes);
    expect((await permissoes(dataSource))[PERFIL_PRONTO.GESTOR_DOCUMENTAL]).toEqual(['VISUALIZAR', 'CLASSIFICAR']);
    await banco.migrar();
    expect(await tabelas(dataSource)).toEqual(TABELAS);
  });

  it('should take the lock on the items away on revert, and put it back', async () => {
    banco = await createEmptyDatabase('gestao_trava');
    const { dataSource } = banco;
    await banco.migrar('Seguinte1782951101001');
    const gatilhos = async () =>
      (await dataSource.query<{ tgname: string }[]>(`SELECT tgname FROM pg_trigger WHERE tgname LIKE 'TRG_%_em_listagem' ORDER BY 1`)).map(({ tgname }) => tgname);
    expect(await gatilhos()).toEqual(['TRG_documento_em_listagem', 'TRG_dossie_em_listagem']);

    await dataSource.undoLastMigration();

    expect(await gatilhos()).toEqual([]);
    expect(await tabelas(dataSource)).toEqual(TABELAS);
    await banco.migrar();
    expect(await gatilhos()).toHaveLength(2);
  });

  it('should not bring back a Gestor documental that the empresa removed', async () => {
    banco = await createEmptyDatabase('gestao_sem_gestor');
    await banco.migrar(MIGRATION);
    await banco.dataSource.query('DELETE FROM perfis WHERE id = $1', [PERFIL_PRONTO.GESTOR_DOCUMENTAL]);
    const antes = await permissoes(banco.dataSource);

    await banco.migrar();

    expect(await permissoes(banco.dataSource)).toEqual(antes);
  });

  describe('o que o banco recusa', () => {
    beforeEach(async () => {
      banco = await createEmptyDatabase('gestao_regras');
      await banco.migrar();
    });

    it('should accept one decision in force and one Listagem in progress per item', async () => {
      const { dataSource } = banco;
      const item = '99999999-0000-4000-8000-000000000001';
      const decidir = () =>
        inserir(
          dataSource,
          `INSERT INTO avaliacoes (item_tipo, item_id, decisao, documentos, decidido_por_nome) VALUES ('DOSSIE', $1, 'ELIMINAR', '{}', 'Ana')`,
          [item],
        );
      const avaliacao = await decidir();
      await expect(decidir()).rejects.toMatchObject({ code: '23505' });

      const fin = await inserir(dataSource, `INSERT INTO departments (nome, sigla) VALUES ('Fin', 'FIN')`);
      const montar = async (sequencia: number, emAndamento: boolean) => {
        const listagem = await inserir(
          dataSource,
          `INSERT INTO listagens_eliminacao (ano, sequencia, status, departamento_id, departamento_nome, montada_por_nome)
           VALUES (2026, $1, 'MONTADA', $2, 'Fin', 'Ana')`,
          [sequencia, fin],
        );
        return inserir(
          dataSource,
          `INSERT INTO listagem_itens (listagem_id, em_andamento, ordem, item_tipo, item_id, avaliacao_id, nome, classe,
             temporalidade_versao, inicio_contagem, cumprido_em, data_inicial, data_final, tem_suporte_fisico)
           VALUES ($1, $2, 1, 'DOSSIE', $3, $4, 'D', '010', 1, '2020-01-01', '2021-01-01', '2019-01-01', '2019-01-01', false)`,
          [listagem, emAndamento, item, avaliacao],
        );
      };
      await montar(1, true);
      await montar(2, false);
      await expect(montar(3, true)).rejects.toMatchObject({ code: '23505' });
      await expect(dataSource.query('DELETE FROM departments WHERE id = $1', [fin])).rejects.toMatchObject({ code: '23503' });
    });

    it('should never store a Listagem decided or executed by who assembled it', async () => {
      const { dataSource } = banco;
      const fin = await inserir(dataSource, `INSERT INTO departments (nome, sigla) VALUES ('Fin', 'FIN')`);
      const ana = await inserir(dataSource, `INSERT INTO users (name, email, password_hash) VALUES ('Ana', 'a@t.local', 'x')`);
      const listagem = await inserir(
        dataSource,
        `INSERT INTO listagens_eliminacao (ano, sequencia, status, departamento_id, departamento_nome, montada_por, montada_por_nome)
         VALUES (2026, 1, 'MONTADA', $1, 'Fin', $2, 'Ana')`,
        [fin, ana],
      );
      for (const coluna of ['decidida_por', 'executada_por']) {
        await expect(
          dataSource.query(`UPDATE listagens_eliminacao SET ${coluna} = $1 WHERE id = $2`, [ana, listagem]),
        ).rejects.toMatchObject({ code: '23514' });
      }
    });
  });
});
