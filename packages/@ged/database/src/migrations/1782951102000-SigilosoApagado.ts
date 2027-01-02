import type { MigrationInterface, QueryRunner } from 'typeorm';

// Guias, Termos e Listagens guardam uma cópia dos Documentos, com o Nível daquele dia. Se o Documento virou
// Sigiloso depois e saiu do Acervo, só isto diz que a cópia não pode mais ser lida por todos. Anotado pelo banco
// porque há mais de um caminho que apaga Documentos.
export class SigilosoApagado1782951102000 implements MigrationInterface {
  name = 'SigilosoApagado1782951102000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "sigilosos_apagados" (
        "document_id" uuid NOT NULL,
        CONSTRAINT "PK_sigilosos_apagados" PRIMARY KEY ("document_id")
      )
    `);
    await queryRunner.query(`
      CREATE FUNCTION "anotar_sigiloso_apagado"() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO sigilosos_apagados (document_id) VALUES (OLD.id) ON CONFLICT DO NOTHING;
        RETURN NULL;
      END $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER "TRG_sigiloso_apagado" AFTER DELETE ON "documents"
        FOR EACH ROW WHEN (OLD.nivel_acesso = 'SIGILOSO') EXECUTE FUNCTION "anotar_sigiloso_apagado"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER "TRG_sigiloso_apagado" ON "documents"`);
    await queryRunner.query(`DROP FUNCTION "anotar_sigiloso_apagado"()`);
    await queryRunner.query(`DROP TABLE "sigilosos_apagados"`);
  }
}
