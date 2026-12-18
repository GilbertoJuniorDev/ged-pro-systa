import type { DataSource, QueryRunner } from 'typeorm';
import { Document, ORIGEM_DOCUMENTO, TipoDocumental } from '@ged/database';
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
});
