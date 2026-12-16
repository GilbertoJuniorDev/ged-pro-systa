import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { IStorageService } from '../../storage/interfaces/storage.interface';
import {
  HashConteudoBackfillService,
  type DocumentoSemHash,
  type IHashConteudoRepository,
} from './hash-conteudo-backfill.service';

const sha256 = (texto: string): string => createHash('sha256').update(texto).digest('hex');

class InMemoryHashRepository implements IHashConteudoRepository {
  constructor(readonly rows: Map<string, { arquivoChave: string; hashSha256: string | null }>) {}

  async listarSemHash(aposId: string | null, limite: number): Promise<DocumentoSemHash[]> {
    return [...this.rows.entries()]
      .filter(([id, row]) => row.hashSha256 === null && (aposId === null || id > aposId))
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, limite)
      .map(([id, row]) => ({ id, arquivoChave: row.arquivoChave }));
  }

  async gravarHash(id: string, hash: string): Promise<void> {
    const row = this.rows.get(id);
    if (row) row.hashSha256 = hash;
  }
}

function storageCom(conteudos: Record<string, string>): IStorageService {
  return {
    save: jest.fn(),
    delete: jest.fn(),
    getStream: async (chave: string) => {
      const conteudo = conteudos[chave];
      if (conteudo === undefined) throw new Error('NoSuchKey');
      return Readable.from([Buffer.from(conteudo)]);
    },
  };
}

describe('HashConteudoBackfillService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('should compute the hash of old documents reading the Conteúdo from the Storage, in lotes', async () => {
    const repo = new InMemoryHashRepository(
      new Map([
        ['doc-1', { arquivoChave: 'a', hashSha256: null }],
        ['doc-2', { arquivoChave: 'b', hashSha256: null }],
        ['doc-3', { arquivoChave: 'c', hashSha256: null }],
        ['doc-4', { arquivoChave: 'd', hashSha256: 'ja-calculado' }],
      ]),
    );
    const service = new HashConteudoBackfillService(
      repo,
      storageCom({ a: 'um', b: 'dois', c: 'três', d: 'quatro' }),
    );

    const resultado = await service.executar(2);

    expect(resultado).toEqual({ calculados: 3, falhas: 0 });
    expect(repo.rows.get('doc-1')?.hashSha256).toBe(sha256('um'));
    expect(repo.rows.get('doc-2')?.hashSha256).toBe(sha256('dois'));
    expect(repo.rows.get('doc-3')?.hashSha256).toBe(sha256('três'));
    expect(repo.rows.get('doc-4')?.hashSha256).toBe('ja-calculado');
  });

  it('should skip a document whose Conteúdo cannot be read and go on with the others', async () => {
    const repo = new InMemoryHashRepository(
      new Map([
        ['doc-1', { arquivoChave: 'sumiu', hashSha256: null }],
        ['doc-2', { arquivoChave: 'b', hashSha256: null }],
      ]),
    );
    const service = new HashConteudoBackfillService(repo, storageCom({ b: 'dois' }));

    const resultado = await service.executar(1);

    expect(resultado).toEqual({ calculados: 1, falhas: 1 });
    expect(repo.rows.get('doc-1')?.hashSha256).toBeNull();
    expect(repo.rows.get('doc-2')?.hashSha256).toBe(sha256('dois'));
  });
});
