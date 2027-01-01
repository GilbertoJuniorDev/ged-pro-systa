import type { MigrationInterface, QueryRunner } from 'typeorm';

// Enquanto um item está numa Listagem de eliminação em andamento, nem ele nem os Documentos dele mudam, saem
// ou recebem outros. A trava fica no banco porque muitos caminhos gravam em `documents` e `dossies`; a API
// traduz o código LE001 numa recusa.
export class TravaDoItemEmListagem1782951101000 implements MigrationInterface {
  name = 'TravaDoItemEmListagem1782951101000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // O que não muda o Documento: a conta removida de quem o protocolou, excluiu ou pediu a exclusão, e a
    // rotina que completa o hash.
    await queryRunner.query(`
      CREATE FUNCTION "documento_em_listagem"() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        ignorados CONSTANT text[] := ARRAY['criado_por', 'excluido_por', 'exclusao_solicitada_por', 'hash_sha256', 'updated_at'];
      BEGIN
        IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - ignorados = to_jsonb(OLD) - ignorados THEN
          RETURN NEW;
        END IF;
        IF TG_OP <> 'INSERT' AND EXISTS (
          SELECT 1 FROM listagem_documentos ld JOIN listagem_itens li ON li.id = ld.listagem_item_id
          WHERE li.em_andamento AND ld.document_id = OLD.id
        ) THEN
          RAISE EXCEPTION 'documento % em listagem de eliminação', OLD.id USING ERRCODE = 'LE001';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        -- Na Lixeira, não conta como do Dossiê. O que já estava nele não o trava: quem monta uma Listagem trava
        -- o Dossiê e depois os Documentos, e a ordem contrária prenderia um ao outro.
        IF NEW.dossie_id IS NOT NULL AND NEW.excluido_em IS NULL AND (
          TG_OP = 'INSERT' OR OLD.dossie_id IS DISTINCT FROM NEW.dossie_id OR OLD.excluido_em IS NOT NULL
        ) THEN
          -- Espera quem estiver montando uma Listagem com este Dossiê.
          PERFORM 1 FROM dossies WHERE id = NEW.dossie_id FOR KEY SHARE;
          IF EXISTS (
            SELECT 1 FROM listagem_itens li
            WHERE li.em_andamento AND li.item_tipo = 'DOSSIE' AND li.item_id = NEW.dossie_id
          ) THEN
            RAISE EXCEPTION 'dossiê % em listagem de eliminação', NEW.dossie_id USING ERRCODE = 'LE001';
          END IF;
        END IF;
        RETURN NEW;
      END $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER "TRG_documento_em_listagem" BEFORE INSERT OR UPDATE OR DELETE ON "documents"
        FOR EACH ROW EXECUTE FUNCTION "documento_em_listagem"()
    `);

    await queryRunner.query(`
      CREATE FUNCTION "dossie_em_listagem"() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - 'updated_at' = to_jsonb(OLD) - 'updated_at' THEN
          RETURN NEW;
        END IF;
        IF EXISTS (
          SELECT 1 FROM listagem_itens li WHERE li.em_andamento AND li.item_tipo = 'DOSSIE' AND li.item_id = OLD.id
        ) THEN
          RAISE EXCEPTION 'dossiê % em listagem de eliminação', OLD.id USING ERRCODE = 'LE001';
        END IF;
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
      END $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER "TRG_dossie_em_listagem" BEFORE UPDATE OR DELETE ON "dossies"
        FOR EACH ROW EXECUTE FUNCTION "dossie_em_listagem"()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER "TRG_dossie_em_listagem" ON "dossies"`);
    await queryRunner.query(`DROP FUNCTION "dossie_em_listagem"()`);
    await queryRunner.query(`DROP TRIGGER "TRG_documento_em_listagem" ON "documents"`);
    await queryRunner.query(`DROP FUNCTION "documento_em_listagem"()`);
  }
}
