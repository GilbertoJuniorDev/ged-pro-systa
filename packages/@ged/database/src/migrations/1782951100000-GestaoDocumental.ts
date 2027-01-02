import type { MigrationInterface, QueryRunner } from 'typeorm';

// Cópia de propósito do id do perfil pronto Gestor documental: a migration não muda se ele mudar.
const GESTOR_DOCUMENTAL = '1007c0cf-ec1b-40eb-8074-1c21ff238d50';

const TABELAS = [
  'comissao_membros', 'listagem_documentos', 'listagem_itens', 'listagens_eliminacao',
  'ato_itens', 'atos', 'gestao_sequencias', 'envios_para_avaliacao', 'avaliacoes',
];

// Gestão documental: Avaliação, Transferência e Recolhimento em lote e Eliminação. Só acrescenta: nenhum
// Documento, Dossiê ou decisão que já existe muda.
export class GestaoDocumental1782951100000 implements MigrationInterface {
  name = 'GestaoDocumental1782951100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "avaliacoes" (
        "id"                uuid NOT NULL DEFAULT gen_random_uuid(),
        "item_tipo"         varchar(10) NOT NULL,
        "item_id"           uuid NOT NULL,
        "decisao"           varchar(12) NOT NULL,
        "justificativa"     varchar(1000),
        "prorrogado_ate"    date,
        "documentos"        uuid[] NOT NULL,
        "decidido_por"      uuid,
        "decidido_por_nome" varchar NOT NULL,
        "decidido_em"       timestamptz NOT NULL DEFAULT now(),
        "substituida_em"    timestamptz,
        CONSTRAINT "PK_avaliacoes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_avaliacoes_decidido_por" FOREIGN KEY ("decidido_por") REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_avaliacoes_item_tipo" CHECK ("item_tipo" IN ('DOSSIE', 'DOCUMENTO')),
        CONSTRAINT "CHK_avaliacoes_decisao" CHECK ("decisao" IN ('ELIMINAR', 'PERMANENTE', 'PRORROGAR')),
        CONSTRAINT "CHK_avaliacoes_prorrogado_ate" CHECK (("decisao" = 'PRORROGAR') = ("prorrogado_ate" IS NOT NULL))
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_avaliacoes_em_vigor" ON "avaliacoes" ("item_tipo", "item_id") WHERE "substituida_em" IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE "envios_para_avaliacao" (
        "id"               uuid NOT NULL DEFAULT gen_random_uuid(),
        "document_id"      uuid NOT NULL,
        "motivo"           varchar(500) NOT NULL,
        "enviado_por"      uuid,
        "enviado_por_nome" varchar NOT NULL,
        "enviado_em"       timestamptz NOT NULL DEFAULT now(),
        "resolvido_em"     timestamptz,
        "resolvido_por"    uuid,
        CONSTRAINT "PK_envios_para_avaliacao" PRIMARY KEY ("id"),
        CONSTRAINT "FK_envios_document_id" FOREIGN KEY ("document_id") REFERENCES "documents" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_envios_enviado_por" FOREIGN KEY ("enviado_por") REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "FK_envios_resolvido_por" FOREIGN KEY ("resolvido_por") REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_envios_document_id" ON "envios_para_avaliacao" ("document_id")`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_envios_aberto" ON "envios_para_avaliacao" ("document_id") WHERE "resolvido_em" IS NULL
    `);

    // Uma linha por tipo e ano. Quem numera trava a linha até o fim da transação, como em protocolo_sequencias.
    await queryRunner.query(`
      CREATE TABLE "gestao_sequencias" (
        "tipo"             varchar(15) NOT NULL,
        "ano"              int NOT NULL,
        "ultima_sequencia" int NOT NULL,
        CONSTRAINT "PK_gestao_sequencias" PRIMARY KEY ("tipo", "ano"),
        CONSTRAINT "CHK_gestao_sequencias_ultima" CHECK ("ultima_sequencia" > 0)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "atos" (
        "id"                  uuid NOT NULL DEFAULT gen_random_uuid(),
        "tipo"                varchar(15) NOT NULL,
        "ano"                 int NOT NULL,
        "sequencia"           int NOT NULL,
        "departamento_id"     uuid NOT NULL,
        "departamento_nome"   varchar NOT NULL,
        "empresa_nome"        varchar,
        "empresa_cnpj"        varchar(14),
        "justificativa"       varchar(1000),
        "nova_localizacao"    varchar(255),
        "registrado_por"      uuid,
        "registrado_por_nome" varchar NOT NULL,
        "registrado_em"       timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_atos" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_atos_numero" UNIQUE ("tipo", "ano", "sequencia"),
        CONSTRAINT "CHK_atos_tipo" CHECK ("tipo" IN ('TRANSFERENCIA', 'RECOLHIMENTO')),
        CONSTRAINT "FK_atos_departamento_id" FOREIGN KEY ("departamento_id") REFERENCES "departments" ("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_atos_registrado_por" FOREIGN KEY ("registrado_por") REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_atos_departamento_id" ON "atos" ("departamento_id", "tipo")`);
    await queryRunner.query(`
      CREATE TABLE "ato_itens" (
        "id"                   uuid NOT NULL DEFAULT gen_random_uuid(),
        "ato_id"               uuid NOT NULL,
        "ordem"                int NOT NULL,
        "item_tipo"            varchar(10) NOT NULL,
        "item_id"              uuid NOT NULL,
        "nome"                 varchar NOT NULL,
        "numero_protocolo"     varchar(11),
        "classe"               varchar NOT NULL,
        "temporalidade_versao" int,
        "inicio_contagem"      date,
        "cumprido_em"          date,
        "destinacao"           varchar(20),
        "antes_do_prazo"       boolean NOT NULL,
        "localizacao"          varchar,
        "documentos"           jsonb NOT NULL,
        CONSTRAINT "PK_ato_itens" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_ato_itens_item" UNIQUE ("ato_id", "item_tipo", "item_id"),
        CONSTRAINT "FK_ato_itens_ato_id" FOREIGN KEY ("ato_id") REFERENCES "atos" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_ato_itens_item" ON "ato_itens" ("item_tipo", "item_id")`);

    await queryRunner.query(`
      CREATE TABLE "listagens_eliminacao" (
        "id"                        uuid NOT NULL DEFAULT gen_random_uuid(),
        "ano"                       int NOT NULL,
        "sequencia"                 int NOT NULL,
        "status"                    varchar(10) NOT NULL,
        "departamento_id"           uuid NOT NULL,
        "departamento_nome"         varchar NOT NULL,
        "empresa_nome"              varchar,
        "empresa_cnpj"              varchar(14),
        "montada_por"               uuid,
        "montada_por_nome"          varchar NOT NULL,
        "montada_em"                timestamptz NOT NULL DEFAULT now(),
        "decidida_por"              uuid,
        "decidida_por_nome"         varchar,
        "decidida_em"               timestamptz,
        "motivo_recusa"             varchar(1000),
        "comissao"                  jsonb,
        "edital_obrigatorio"        boolean,
        "edital_publicado_por_nome" varchar,
        "edital_publicado_em"       timestamptz,
        "edital_ate"                date,
        "executada_por"             uuid,
        "executada_por_nome"        varchar,
        "executada_em"              timestamptz,
        "cancelada_por_nome"        varchar,
        "cancelada_em"              timestamptz,
        CONSTRAINT "PK_listagens_eliminacao" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_listagens_numero" UNIQUE ("ano", "sequencia"),
        CONSTRAINT "CHK_listagens_status"
          CHECK ("status" IN ('MONTADA', 'APROVADA', 'EM_EDITAL', 'EXECUTADA', 'RECUSADA', 'CANCELADA')),
        CONSTRAINT "CHK_listagens_outra_pessoa" CHECK (
          ("decidida_por" IS NULL OR "decidida_por" IS DISTINCT FROM "montada_por")
          AND ("executada_por" IS NULL OR "executada_por" IS DISTINCT FROM "montada_por")
        ),
        CONSTRAINT "FK_listagens_departamento_id" FOREIGN KEY ("departamento_id") REFERENCES "departments" ("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_listagens_montada_por" FOREIGN KEY ("montada_por") REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "FK_listagens_decidida_por" FOREIGN KEY ("decidida_por") REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "FK_listagens_executada_por" FOREIGN KEY ("executada_por") REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_listagens_departamento_id" ON "listagens_eliminacao" ("departamento_id")`);
    await queryRunner.query(`
      CREATE TABLE "listagem_itens" (
        "id"                   uuid NOT NULL DEFAULT gen_random_uuid(),
        "listagem_id"          uuid NOT NULL,
        "em_andamento"         boolean NOT NULL DEFAULT true,
        "ordem"                int NOT NULL,
        "item_tipo"            varchar(10) NOT NULL,
        "item_id"              uuid NOT NULL,
        "avaliacao_id"         uuid NOT NULL,
        "nome"                 varchar NOT NULL,
        "numero_protocolo"     varchar(11),
        "classe"               varchar NOT NULL,
        "temporalidade_versao" int NOT NULL,
        "inicio_contagem"      date NOT NULL,
        "cumprido_em"          date NOT NULL,
        "data_inicial"         date NOT NULL,
        "data_final"           date NOT NULL,
        "tem_suporte_fisico"   boolean NOT NULL,
        "metodo_descarte"      varchar(200),
        CONSTRAINT "PK_listagem_itens" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_listagem_itens_tipo" CHECK ("item_tipo" IN ('DOSSIE', 'DOCUMENTO')),
        CONSTRAINT "FK_listagem_itens_listagem_id" FOREIGN KEY ("listagem_id") REFERENCES "listagens_eliminacao" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_listagem_itens_avaliacao_id" FOREIGN KEY ("avaliacao_id") REFERENCES "avaliacoes" ("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_listagem_itens_listagem_id" ON "listagem_itens" ("listagem_id")`);
    // Um item só fica em uma Listagem em andamento, mesmo com duas pessoas montando ao mesmo tempo.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_listagem_itens_em_andamento" ON "listagem_itens" ("item_tipo", "item_id") WHERE "em_andamento"
    `);
    await queryRunner.query(`
      CREATE TABLE "listagem_documentos" (
        "id"                  uuid NOT NULL DEFAULT gen_random_uuid(),
        "listagem_item_id"    uuid NOT NULL,
        "document_id"         uuid NOT NULL,
        "nome"                varchar NOT NULL,
        "numero_protocolo"    varchar(11) NOT NULL,
        "nivel_acesso"        varchar(10) NOT NULL,
        "data_documento"      date NOT NULL,
        "temporalidade_id"    uuid NOT NULL,
        "arquivo_chave"       varchar NOT NULL,
        "eliminado_em"        timestamptz,
        "conteudo_apagado_em" timestamptz,
        "falhas_no_storage"   int NOT NULL DEFAULT 0,
        "ultima_falha"        varchar(500),
        CONSTRAINT "PK_listagem_documentos" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_listagem_documentos" UNIQUE ("listagem_item_id", "document_id"),
        CONSTRAINT "FK_listagem_documentos_item" FOREIGN KEY ("listagem_item_id") REFERENCES "listagem_itens" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_listagem_documentos_document_id" ON "listagem_documentos" ("document_id")`);
    await queryRunner.query(`
      CREATE INDEX "IDX_listagem_documentos_a_apagar" ON "listagem_documentos" ("eliminado_em")
        WHERE "eliminado_em" IS NOT NULL AND "conteudo_apagado_em" IS NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "company"
        ADD "edital_obrigatorio" boolean NOT NULL DEFAULT true,
        ADD "edital_prazo_dias" int NOT NULL DEFAULT 30,
        ADD CONSTRAINT "CHK_company_edital_prazo_dias" CHECK ("edital_prazo_dias" BETWEEN 1 AND 365)
    `);
    await queryRunner.query(`
      CREATE TABLE "comissao_membros" (
        "id"         uuid NOT NULL DEFAULT gen_random_uuid(),
        "company_id" uuid NOT NULL,
        "ordem"      int NOT NULL,
        "nome"       varchar(150) NOT NULL,
        "cargo"      varchar(150) NOT NULL,
        CONSTRAINT "PK_comissao_membros" PRIMARY KEY ("id"),
        CONSTRAINT "FK_comissao_membros_company_id" FOREIGN KEY ("company_id") REFERENCES "company" ("id") ON DELETE CASCADE
      )
    `);

    // Só se a empresa ainda tem o perfil; nenhum outro muda.
    await queryRunner.query(
      `UPDATE "perfis" SET "permissoes" = array_append("permissoes", 'MONTAR_ELIMINACAO')
       WHERE "id" = $1 AND NOT 'MONTAR_ELIMINACAO' = ANY("permissoes")`,
      [GESTOR_DOCUMENTAL],
    );
  }

  // Leva junto as Avaliações, as Guias, os Termos e as Listagens. O que já foi eliminado não volta.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "perfis" SET "permissoes" = array_remove(array_remove("permissoes", 'MONTAR_ELIMINACAO'), 'APROVAR_ELIMINACAO')
      WHERE "permissoes" && ARRAY['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO']
    `);
    for (const tabela of TABELAS) await queryRunner.query(`DROP TABLE "${tabela}"`);
    await queryRunner.query(`ALTER TABLE "company" DROP COLUMN "edital_prazo_dias", DROP COLUMN "edital_obrigatorio"`);
  }
}
