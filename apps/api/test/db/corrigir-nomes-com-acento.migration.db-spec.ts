import { randomUUID } from 'node:crypto';
import type { DataSource, MigrationInterface, QueryRunner } from 'typeorm';
import { ORIGEM_DOCUMENTO } from '@ged/database';
import { nomeDoDocumentoPeloFicheiro } from '@ged/utils';
import { createTestDataSource } from './test-database';

// Correção dos nomes gravados com a codificação trocada, contra Postgres real. Cada teste roda
// numa transação revertida.

interface Nomes {
  readonly nome: string;
  readonly arquivoNome: string;
}

/** O nome como ficou gravado: cada byte do UTF-8 virou um caractere. */
const corrompido = (nome: string): string => Buffer.from(nome, 'utf8').toString('latin1');

describe('CorrigirNomesComAcento', () => {
  let migration: MigrationInterface;
  let dataSource: DataSource;
  let runner: QueryRunner;
  let gravados: number;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    const found = dataSource.migrations.find((m) => m.name === 'CorrigirNomesComAcento1782950525000');
    if (!found) throw new Error('Migration CorrigirNomesComAcento não carregada.');
    migration = found;
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  beforeEach(async () => {
    gravados = 0;
    runner = dataSource.createQueryRunner();
    await runner.startTransaction();
  });

  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
  });

  async function gravar({ nome, arquivoNome }: Nomes, excluidoEm: string | null = null): Promise<string> {
    const id = randomUUID();
    gravados += 1;
    await runner.query(
      `INSERT INTO "documents"
         ("id", "nome", "arquivo_nome", "arquivo_chave", "arquivo_mime_type", "arquivo_tamanho",
          "numero_protocolo", "data_documento", "fase_desde", "origem", "excluido_em", "motivo_exclusao", "updated_at")
       VALUES ($1, $2, $3, $4, 'application/pdf', 1, $5, '2020-01-01', '2020-01-01', $6, $7, $8,
               '2020-01-02 03:04:05')`,
      [
        id,
        nome,
        arquivoNome,
        `teste/${id}`,
        `2098/${String(gravados).padStart(6, '0')}`,
        ORIGEM_DOCUMENTO.NATO_DIGITAL,
        excluidoEm,
        excluidoEm && 'Protocolado por engano',
      ],
    );
    return id;
  }

  async function ler(id: string): Promise<Nomes> {
    const [row]: Nomes[] = await runner.query(
      `SELECT "nome", "arquivo_nome" AS "arquivoNome" FROM "documents" WHERE "id" = $1`,
      [id],
    );
    return row;
  }

  async function lerTodos(ids: readonly string[]): Promise<Nomes[]> {
    const lidos: Nomes[] = [];
    for (const id of ids) lidos.push(await ler(id));
    return lidos;
  }

  it('should fix the name of the Conteúdo and of the Documento', async () => {
    const id = await gravar({ nome: 'RelatÃ³rio de GestÃ£o', arquivoNome: 'RelatÃ³rio de GestÃ£o.pdf' });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: 'Relatório de Gestão', arquivoNome: 'Relatório de Gestão.pdf' });
  });

  it.each([
    ['travessão', 'Ata — março.pdf'],
    ['aspas curvas', 'Contrato “Água Boa”.pdf'],
    ['emoji', 'Aprovação ✅📄.pdf'],
    ['aspas retas, chaves, vírgula e barra invertida', 'Ação "A", {B} \\ C.pdf'],
    ['maiúsculas acentuadas', 'ÀÁÂÃÇÉÊÍÓÔÕÚ.pdf'],
    ['marca de ordem de bytes no início', '\uFEFFAção.pdf'],
  ])('should fix a name with %s', async (_caso, correto) => {
    const id = await gravar({ nome: corrompido(correto), arquivoNome: corrompido(correto) });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: correto, arquivoNome: correto });
  });

  it.each([
    ['correct, with acentos', 'Relatório de Gestão.pdf'],
    ['correct, with acentos side by side', 'Seção de criação — 1ª via.pdf'],
    ['ASCII', 'contrato-2020.pdf'],
    ['with characters outside latin1', 'Ata — “março” ✅.pdf'],
    ['with characters outside latin1 along with a sequence that looks wrong', 'GestÃ£o — 2020.pdf'],
    ['with bytes that are not UTF-8', 'Ã£o é \u00C3(.pdf'],
    ['with an incomplete sequence at the end', 'Ã£o \u00E2\u0080'],
    ['with a sequence longer than needed', '\u00E0\u0080\u0080.pdf'],
    ['with half of a surrogate pair in bytes', '\u00ED\u00A0\u0080.pdf'],
    ['empty', ''],
  ])('should keep a name %s', async (_caso, nome) => {
    const id = await gravar({ nome, arquivoNome: nome });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome, arquivoNome: nome });
  });

  it('should fix only the name that is wrong', async () => {
    const id = await gravar({ nome: 'Prestação de contas', arquivoNome: 'BalanÃ§o.pdf' });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: 'Prestação de contas', arquivoNome: 'Balanço.pdf' });
  });

  it('should recover the whole nome when it was cut in the middle of a character', async () => {
    const correto = `${'x'.repeat(198)}ção de contas.pdf`;
    const arquivoNome = corrompido(correto);
    const nome = nomeDoDocumentoPeloFicheiro(arquivoNome);
    expect(nome).toBe(`${'x'.repeat(198)}Ã§`);
    const cortado = `x${correto}`;
    const id = await gravar({ nome, arquivoNome });
    const idCortado = await gravar({
      nome: nomeDoDocumentoPeloFicheiro(corrompido(cortado)),
      arquivoNome: corrompido(cortado),
    });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: `${'x'.repeat(198)}çã`, arquivoNome: correto });
    expect(await ler(idCortado)).toEqual({ nome: `${'x'.repeat(199)}ç`, arquivoNome: cortado });
  });

  it('should recover the nome that lost its last byte, taken for a space', async () => {
    const arquivoNome = corrompido('Volta à.pdf');
    const id = await gravar({ nome: nomeDoDocumentoPeloFicheiro(arquivoNome), arquivoNome });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: 'Volta à', arquivoNome: 'Volta à.pdf' });
  });

  it('should not leave half an emoji at the end of the nome', async () => {
    const correto = `${'x'.repeat(199)}📄.pdf`;
    const arquivoNome = corrompido(correto);
    const id = await gravar({ nome: nomeDoDocumentoPeloFicheiro(arquivoNome), arquivoNome });

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: 'x'.repeat(199), arquivoNome: correto });
  });

  it('should reach the same result when it runs a second time', async () => {
    const correto = 'Relatório de Gestão.pdf';
    // Baixado com o nome errado e protocolado de novo: a troca se acumulou.
    const acumulado = corrompido(corrompido(correto));
    const casos = [
      { nome: corrompido(correto), arquivoNome: corrompido(correto) },
      { nome: acumulado, arquivoNome: acumulado },
      { nome: corrompido(correto).replace('.pdf', ''), arquivoNome: acumulado },
      { nome: correto, arquivoNome: correto },
    ];
    const ids: string[] = [];
    for (const caso of casos) ids.push(await gravar(caso));

    await migration.up(runner);
    const primeira = await lerTodos(ids);
    await migration.up(runner);

    expect(primeira).toEqual([
      { nome: correto, arquivoNome: correto },
      { nome: correto, arquivoNome: correto },
      { nome: 'Relatório de Gestão', arquivoNome: correto },
      { nome: correto, arquivoNome: correto },
    ]);
    expect(await lerTodos(ids)).toEqual(primeira);
  });

  it('should fix a Documento in the Lixeira without touching its dates', async () => {
    const id = await gravar({ nome: 'GestÃ£o', arquivoNome: 'GestÃ£o.pdf' }, '2020-02-03T04:05:06Z');
    const datas = () =>
      runner.query(
        `SELECT "excluido_em"::text, "updated_at"::text, "created_at"::text FROM "documents" WHERE "id" = $1`,
        [id],
      );
    const antes: unknown = await datas();

    await migration.up(runner);

    expect(await ler(id)).toEqual({ nome: 'Gestão', arquivoNome: 'Gestão.pdf' });
    expect(await datas()).toEqual(antes);
  });

  it('should not change the Auditoria', async () => {
    const entidadeId = await gravar({ nome: 'GestÃ£o', arquivoNome: 'GestÃ£o.pdf' });
    await runner.query(
      `INSERT INTO "audit_logs" ("acao", "entidade", "entidade_id", "dados_novos")
       VALUES ('CREATE', 'Document', $1, '{"nome": "GestÃ£o"}')`,
      [entidadeId],
    );
    const auditoria = () => runner.query(`SELECT * FROM "audit_logs" ORDER BY "id"`);
    const antes: unknown = await auditoria();

    await migration.up(runner);

    expect(await auditoria()).toEqual(antes);
  });

  it('should fix every Documento when there are more than one batch of them', async () => {
    await runner.query(
      `INSERT INTO "documents"
         ("nome", "arquivo_nome", "arquivo_chave", "arquivo_mime_type", "arquivo_tamanho",
          "numero_protocolo", "data_documento", "fase_desde")
       SELECT 'GestÃ£o ' || n, 'GestÃ£o ' || n || '.pdf', 'lote/' || n, 'application/pdf', 1,
              '2097/' || LPAD(n::text, 6, '0'), '2020-01-01', '2020-01-01'
       FROM generate_series(1, 2500) AS n`,
    );

    await migration.up(runner);

    const [{ certos }]: { certos: string }[] = await runner.query(
      `SELECT count(*) AS certos FROM "documents"
       WHERE "arquivo_chave" = 'lote/' || substring("nome" from 8)
         AND "nome" LIKE 'Gestão %' AND "arquivo_nome" = "nome" || '.pdf'`,
    );
    expect(certos).toBe('2500');
  });

  it('should keep the names fixed when reverted', async () => {
    const id = await gravar({ nome: 'GestÃ£o', arquivoNome: 'GestÃ£o.pdf' });
    await migration.up(runner);

    await migration.down(runner);

    expect(await ler(id)).toEqual({ nome: 'Gestão', arquivoNome: 'Gestão.pdf' });
  });
});
