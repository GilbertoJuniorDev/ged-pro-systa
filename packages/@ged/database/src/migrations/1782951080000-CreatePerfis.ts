import type { MigrationInterface, QueryRunner } from 'typeorm';

const ADMINISTRADOR = '15391a86-b358-4449-8d05-ccb232a39b31';
const CONSULTA = 'f27f0b63-793b-4f66-885e-25aa99cd8830';

// Cópia de propósito de `PERFIL_PRONTO` e dos códigos de @ged/types: a migration não pode mudar se
// a lista mudar.
const PRONTOS = [
  {
    id: ADMINISTRADOR,
    nome: 'Administrador',
    escopo: 'EMPRESA',
    descricao: 'Cuida de usuários, cadastros e configurações e acessa todos os departamentos.',
    permissoes: [
      'GERENCIAR_USUARIOS_PERFIS',
      'GERENCIAR_DEPARTAMENTOS',
      'EDITAR_CONFIGURACOES',
      'TROCAR_MODO_USO',
      'GERENCIAR_CLASSIFICACAO',
      'GERENCIAR_ENDERECAMENTO_TIPOS',
      'ACESSAR_TODOS_DEPARTAMENTOS',
      'CONSULTAR_AUDITORIA',
    ],
  },
  {
    id: '3bb95945-7210-4adb-b628-c48c0617b1bc',
    nome: 'Auditor',
    escopo: 'EMPRESA',
    descricao: 'Consulta o registro das ações realizadas no sistema.',
    permissoes: ['CONSULTAR_AUDITORIA'],
  },
  {
    id: '1007c0cf-ec1b-40eb-8074-1c21ff238d50',
    nome: 'Gestor documental',
    escopo: 'DEPARTAMENTO',
    descricao: 'Cuida de todo o Acervo do departamento, do Protocolo ao Nível de acesso e à Lixeira.',
    permissoes: [
      'VISUALIZAR',
      'BAIXAR',
      'PROTOCOLAR',
      'EDITAR_DOCUMENTOS',
      'GERENCIAR_DOSSIES',
      'GERENCIAR_ARQUIVOS',
      'EXCLUIR',
      'GERENCIAR_LIXEIRA',
      'CLASSIFICAR',
      'GERENCIAR_NIVEL_ACESSO',
      'TRANSFERIR_RECOLHER',
      'APROVAR_EXCLUSAO',
    ],
  },
  {
    id: '0af3b3e8-391f-40e0-bac8-f48feba37a3f',
    nome: 'Protocolista',
    escopo: 'DEPARTAMENTO',
    descricao: 'Mantém o Acervo do dia a dia: protocola, edita e organiza em Dossiês.',
    permissoes: ['VISUALIZAR', 'BAIXAR', 'PROTOCOLAR', 'EDITAR_DOCUMENTOS', 'GERENCIAR_DOSSIES', 'EXCLUIR'],
  },
  {
    id: CONSULTA,
    nome: 'Consulta',
    escopo: 'DEPARTAMENTO',
    descricao: 'Vê e baixa os documentos do departamento, sem alterar nada.',
    permissoes: ['VISUALIZAR', 'BAIXAR'],
  },
] as const;

// Perfis (spec #79, ticket #80, ADR 0006): o modelo novo, ao lado do antigo, que ainda decide o
// acesso. Os perfis prontos nascem aqui, e não na carga inicial, que não roda em toda instalação.
// Admin vira Administrador e usuário comum vira Consulta em cada departamento que tem. Quem acessa
// todos os departamentos (Admin e Super Admin) perde os vínculos. Pode rodar de novo sem efeito.
export class CreatePerfis1782951080000 implements MigrationInterface {
  name = 'CreatePerfis1782951080000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "perfis" (
        "id"         uuid NOT NULL DEFAULT gen_random_uuid(),
        "nome"       varchar(100) NOT NULL,
        "escopo"     varchar(20) NOT NULL,
        "descricao"  varchar(255),
        "permissoes" text[] NOT NULL DEFAULT '{}',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_perfis" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_perfis_escopo" CHECK ("escopo" IN ('EMPRESA', 'DEPARTAMENTO'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_perfis_escopo_nome" ON "perfis" ("escopo", LOWER("nome"))`,
    );
    for (const { id, nome, escopo, descricao, permissoes } of PRONTOS) {
      await queryRunner.query(
        `INSERT INTO "perfis" ("id", "nome", "escopo", "descricao", "permissoes")
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("id") DO NOTHING`,
        [id, nome, escopo, descricao, permissoes],
      );
    }

    await queryRunner.query(`
      ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "perfil_empresa_id" uuid
        CONSTRAINT "FK_users_perfil_empresa_id" REFERENCES "perfis" ("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_users_perfil_empresa_id" ON "users" ("perfil_empresa_id")`,
    );
    await queryRunner.query(
      `UPDATE "users" SET "perfil_empresa_id" = $1 WHERE "role" = 'ADMIN' AND "perfil_empresa_id" IS NULL`,
      [ADMINISTRADOR],
    );

    await queryRunner.query(`
      DELETE FROM "user_departments" ud USING "users" u
      WHERE u."id" = ud."usuario_id" AND u."role" IN ('ADMIN', 'SUPER_ADMIN')
    `);
    await queryRunner.query(`
      ALTER TABLE "user_departments" ADD COLUMN IF NOT EXISTS "perfil_id" uuid
        CONSTRAINT "FK_user_departments_perfil_id" REFERENCES "perfis" ("id") ON DELETE RESTRICT
    `);
    await queryRunner.query(`UPDATE "user_departments" SET "perfil_id" = $1 WHERE "perfil_id" IS NULL`, [
      CONSULTA,
    ]);
    await queryRunner.query(`ALTER TABLE "user_departments" ALTER COLUMN "perfil_id" SET NOT NULL`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_user_departments_perfil_id" ON "user_departments" ("perfil_id")`,
    );
  }

  // Os vínculos retirados de Admin e Super Admin não voltam: eles acessam todos os departamentos.
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user_departments" DROP COLUMN IF EXISTS "perfil_id"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "perfil_empresa_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "perfis"`);
  }
}
