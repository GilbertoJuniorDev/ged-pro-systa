import type { MigrationInterface, QueryRunner } from 'typeorm';

// Endereçamento (spec #30, ticket #48): os locais físicos viram cadastro hierárquico
// (prédio > sala > estante > prateleira > caixa) e o Arquivo passa a apontar para um nó,
// em vez dos cinco campos de texto livre. O Arquivo ganha também suporte, responsável e
// data de abertura.
//
// Conversão do texto livre: nível a nível, cada Arquivo desce do nó já resolvido (ou da
// raiz) para o filho com o mesmo texto normalizado (sem espaços extras, minúsculas),
// criando o nó quando ainda não existe. Assim combinações distintas viram caminhos
// distintos e grafias que só diferem em caixa/espaços se fundem num nó só. Níveis vazios
// são pulados (ex.: sala sem prédio vira raiz). O nome exibido do nó é a menor grafia
// encontrada, para o resultado ser determinístico.
const NIVEIS = [
  { nivel: 'PREDIO', coluna: 'predio' },
  { nivel: 'SALA', coluna: 'sala' },
  { nivel: 'ESTANTE', coluna: 'estante' },
  { nivel: 'PRATELEIRA', coluna: 'prateleira' },
  { nivel: 'CAIXA', coluna: 'caixa' },
] as const;

// Mesma regra de normalizarNomeEnderecamento (apps/api/src/modules/enderecamento).
function exibicao(coluna: string): string {
  return `regexp_replace(btrim(a."${coluna}"), '\\s+', ' ', 'g')`;
}

function normalizado(coluna: string): string {
  return `lower(${exibicao(coluna)})`;
}

export class CreateEnderecamento1782950448000 implements MigrationInterface {
  name = 'CreateEnderecamento1782950448000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "enderecamentos_nivel_enum" AS ENUM ('PREDIO', 'SALA', 'ESTANTE', 'PRATELEIRA', 'CAIXA');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "enderecamentos" (
        "id"               UUID                        NOT NULL DEFAULT gen_random_uuid(),
        "nivel"            "enderecamentos_nivel_enum" NOT NULL,
        "nome"             VARCHAR                     NOT NULL,
        "nome_normalizado" VARCHAR                     NOT NULL,
        "pai_id"           UUID,
        "created_at"       TIMESTAMP                   NOT NULL DEFAULT now(),
        "updated_at"       TIMESTAMP                   NOT NULL DEFAULT now(),
        CONSTRAINT "PK_enderecamentos_id"     PRIMARY KEY ("id"),
        CONSTRAINT "FK_enderecamentos_pai_id" FOREIGN KEY ("pai_id")
          REFERENCES "enderecamentos" ("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_enderecamentos_pai_id" ON "enderecamentos" ("pai_id")
    `);
    // Irmãos do mesmo nível não repetem nome; raízes (pai nulo) também não entre si.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_enderecamentos_irmaos" ON "enderecamentos" (
        COALESCE("pai_id", '00000000-0000-0000-0000-000000000000'::uuid),
        "nivel",
        "nome_normalizado"
      )
    `);

    await queryRunner.query(`ALTER TABLE "arquivos" ADD "enderecamento_id" UUID`);

    for (const { nivel, coluna } of NIVEIS) {
      await queryRunner.query(`
        INSERT INTO "enderecamentos" ("nivel", "nome", "nome_normalizado", "pai_id")
        SELECT '${nivel}', MIN(${exibicao(coluna)}), ${normalizado(coluna)}, a."enderecamento_id"
        FROM "arquivos" a
        WHERE ${normalizado(coluna)} <> ''
        GROUP BY a."enderecamento_id", ${normalizado(coluna)}
      `);
      await queryRunner.query(`
        UPDATE "arquivos" a
        SET "enderecamento_id" = e."id"
        FROM "enderecamentos" e
        WHERE ${normalizado(coluna)} <> ''
          AND e."nivel" = '${nivel}'
          AND e."nome_normalizado" = ${normalizado(coluna)}
          AND e."pai_id" IS NOT DISTINCT FROM a."enderecamento_id"
      `);
    }

    await queryRunner.query(`
      ALTER TABLE "arquivos" ADD CONSTRAINT "FK_arquivos_enderecamento_id"
        FOREIGN KEY ("enderecamento_id") REFERENCES "enderecamentos" ("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_arquivos_enderecamento_id" ON "arquivos" ("enderecamento_id")`,
    );
    for (const { coluna } of NIVEIS) {
      await queryRunner.query(`ALTER TABLE "arquivos" DROP COLUMN "${coluna}"`);
    }

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "arquivos_suporte_enum" AS ENUM ('FISICO', 'DIGITAL', 'HIBRIDO');
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await queryRunner.query(
      `ALTER TABLE "arquivos" ADD "suporte" "arquivos_suporte_enum" NOT NULL DEFAULT 'FISICO'`,
    );
    await queryRunner.query(`ALTER TABLE "arquivos" ADD "responsavel_id" UUID`);
    await queryRunner.query(`
      ALTER TABLE "arquivos" ADD CONSTRAINT "FK_arquivos_responsavel_id"
        FOREIGN KEY ("responsavel_id") REFERENCES "users" ("id") ON DELETE SET NULL
    `);
    // Arquivos existentes: abertos na data em que foram cadastrados.
    await queryRunner.query(`ALTER TABLE "arquivos" ADD "data_abertura" DATE`);
    await queryRunner.query(`UPDATE "arquivos" SET "data_abertura" = "created_at"::date`);
    await queryRunner.query(`
      ALTER TABLE "arquivos"
        ALTER COLUMN "data_abertura" SET NOT NULL,
        ALTER COLUMN "data_abertura" SET DEFAULT CURRENT_DATE
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "arquivos" DROP COLUMN "data_abertura"`);
    await queryRunner.query(`ALTER TABLE "arquivos" DROP CONSTRAINT "FK_arquivos_responsavel_id"`);
    await queryRunner.query(`ALTER TABLE "arquivos" DROP COLUMN "responsavel_id"`);
    await queryRunner.query(`ALTER TABLE "arquivos" DROP COLUMN "suporte"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "arquivos_suporte_enum"`);

    for (const { coluna } of NIVEIS) {
      await queryRunner.query(`ALTER TABLE "arquivos" ADD "${coluna}" VARCHAR`);
    }
    // Reconstrói o texto livre a partir dos ancestrais do nó de cada Arquivo.
    for (const { nivel, coluna } of NIVEIS) {
      await queryRunner.query(`
        WITH RECURSIVE ancestrais AS (
          SELECT a."id" AS "arquivo_id", e."id", e."nivel", e."nome", e."pai_id"
          FROM "arquivos" a JOIN "enderecamentos" e ON e."id" = a."enderecamento_id"
          UNION ALL
          SELECT anc."arquivo_id", e."id", e."nivel", e."nome", e."pai_id"
          FROM ancestrais anc JOIN "enderecamentos" e ON e."id" = anc."pai_id"
        )
        UPDATE "arquivos" a SET "${coluna}" = anc."nome"
        FROM ancestrais anc
        WHERE anc."arquivo_id" = a."id" AND anc."nivel" = '${nivel}'
      `);
    }
    await queryRunner.query(`ALTER TABLE "arquivos" DROP CONSTRAINT "FK_arquivos_enderecamento_id"`);
    await queryRunner.query(`ALTER TABLE "arquivos" DROP COLUMN "enderecamento_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "enderecamentos"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "enderecamentos_nivel_enum"`);
  }
}
