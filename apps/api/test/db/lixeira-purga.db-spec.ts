import { randomUUID } from 'node:crypto';
import { In, type DataSource, type QueryRunner } from 'typeorm';
import { Document } from '@ged/database';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { LixeiraPurgaService } from '@/modules/documents/lixeira/lixeira-purga.service';
import type { IStorageService } from '@/modules/storage/interfaces/storage.interface';
import { createTestDataSource } from './test-database';

// Purga em uma data antiga: só os Documentos deste arquivo estão vencidos nela.
const AGORA = new Date('2001-03-01T03:00:00Z');
const LIMITE = new Date('2001-01-30T03:00:00Z');
const VENCIDO = new Date('2001-01-01T00:00:00Z');

// Contra Postgres real: é a trava da linha que decide entre a purga e a restauração
// simultâneas, e um fake em memória não a tem. Grava de verdade (cada lado usa a própria
// conexão) e limpa no fim.
describe('Purga da Lixeira e restauração (Postgres)', () => {
  let dataSource: DataSource;
  let repository: DocumentsRepository;
  let outraConexao: QueryRunner;
  let conteudosApagados: string[];
  let purgasAuditadas: (string | null | undefined)[];
  const criados: string[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    repository = new DocumentsRepository(dataSource.getRepository(Document));
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  beforeEach(() => {
    outraConexao = dataSource.createQueryRunner();
    conteudosApagados = [];
    purgasAuditadas = [];
  });

  afterEach(async () => {
    if (outraConexao.isTransactionActive) await outraConexao.rollbackTransaction();
    await outraConexao.release();
    await dataSource.manager.delete(Document, { id: In(criados.splice(0)) });
  });

  async function vencido(): Promise<Document> {
    const sufixo = randomUUID();
    const documento = await dataSource.manager.save(Document, {
      nome: 'Purga de teste',
      dataDocumento: new Date(),
      faseDesde: new Date(),
      numeroProtocolo: `2097/${sufixo.slice(0, 6)}`,
      arquivoNome: 'conteudo.pdf',
      arquivoChave: `documentos/${sufixo}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 100,
      excluidoEm: VENCIDO,
      motivoExclusao: 'Duplicado',
    });
    criados.push(documento.id);
    return documento;
  }

  // `aposLer`: o que outra requisição faz entre a leitura dos vencidos e a exclusão.
  function purga(aposLer: () => Promise<unknown> = async () => undefined): LixeiraPurgaService {
    class RepositorioComInterrupcao extends DocumentsRepository {
      override async findExpiradosNaLixeira(limite: Date): Promise<Document[]> {
        const lidos = await super.findExpiradosNaLixeira(limite);
        await aposLer();
        return lidos;
      }
    }
    return new LixeiraPurgaService(
      new RepositorioComInterrupcao(dataSource.getRepository(Document)),
      { delete: async (chave) => void conteudosApagados.push(chave) } as IStorageService,
      {
        log: async (registro: { entidadeId?: string | null }) => void purgasAuditadas.push(registro.entidadeId),
      } as unknown as AuditLogsService,
    );
  }

  const naOutraConexao = (): DocumentsRepository =>
    new DocumentsRepository(outraConexao.manager.getRepository(Document));

  // Só continua quando alguém espera pela trava que a outra conexão segura.
  async function ateEsperarPelaOutraConexao(): Promise<void> {
    const [{ pid }] = (await outraConexao.query('SELECT pg_backend_pid() AS pid')) as [{ pid: number }];
    const prazo = Date.now() + 10_000;
    while (Date.now() < prazo) {
      const esperando = (await dataSource.query(
        'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
        [pid],
      )) as unknown[];
      if (esperando.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Ninguém esperou pela trava da outra conexão');
  }

  it('should purge the expired Documentos, and only them', async () => {
    const expirado = await vencido();
    const recente = await vencido();
    await repository.update(recente.id, { excluidoEm: LIMITE });

    expect(await purga().purgar(AGORA)).toBe(1);

    expect(await repository.findById(expirado.id)).toBeNull();
    expect(await repository.findById(recente.id)).not.toBeNull();
    expect(conteudosApagados).toEqual([expirado.arquivoChave]);
    expect(purgasAuditadas).toEqual([expirado.id]);
  });

  it.each([
    ['restored', null],
    ['restored and excluded again', new Date('2001-02-28T00:00:00Z')],
  ])(
    'should keep a Documento %s between the reading of the expired ones and the deletion',
    async (_caso, excluidoEm) => {
      const mantido = await vencido();
      const expirado = await vencido();

      const service = purga(async () => {
        await repository.restaurarDaLixeira(mantido.id);
        if (excluidoEm) await repository.update(mantido.id, { excluidoEm, motivoExclusao: 'De novo' });
      });

      expect(await service.purgar(AGORA)).toBe(1);
      expect((await repository.findById(mantido.id))?.excluidoEm).toEqual(excluidoEm);
      expect(await repository.findById(expirado.id)).toBeNull();
      expect(conteudosApagados).toEqual([expirado.arquivoChave]);
      expect(purgasAuditadas).toEqual([expirado.id]);
    },
  );

  it('should keep a Documento whose restauração is being saved when the purga reaches it', async () => {
    const { id } = await vencido();
    await outraConexao.startTransaction();
    await naOutraConexao().restaurarDaLixeira(id);

    const purgados = purga().purgar(AGORA);
    await ateEsperarPelaOutraConexao();
    await outraConexao.commitTransaction();

    expect(await purgados).toBe(0);
    expect((await repository.findById(id))?.excluidoEm).toBeNull();
    expect(conteudosApagados).toEqual([]);
    expect(purgasAuditadas).toEqual([]);
  });

  it('should tell that the Documento left the Lixeira when the purga ends first', async () => {
    const { id } = await vencido();
    await outraConexao.startTransaction();
    expect(await naOutraConexao().apagarSeExpirado(id, LIMITE)).toBe('RESTRITO');

    const restaurado = repository.restaurarDaLixeira(id);
    await ateEsperarPelaOutraConexao();
    await outraConexao.commitTransaction();

    expect(await restaurado).toBeNull();
    expect(await repository.findById(id)).toBeNull();
  });

  it('should tell the Nível de acesso the Documento has when it is deleted', async () => {
    const { id } = await vencido();
    await repository.update(id, { nivelAcesso: 'SIGILOSO' });

    expect(await repository.apagarSeExpirado(id, LIMITE)).toBe('SIGILOSO');
    expect(await repository.apagarSeExpirado(id, LIMITE)).toBeNull();
  });

  it('should restore the Documento as it was, once', async () => {
    const { id, nome } = await vencido();

    expect(await repository.restaurarDaLixeira(id)).toMatchObject({
      id,
      nome,
      excluidoEm: null,
      motivoExclusao: null,
      excluidoPor: null,
    });
    expect(await repository.restaurarDaLixeira(id)).toBeNull();
  });
});
