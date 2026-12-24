import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { Document } from '@ged/database';
import { STORAGE_SERVICE } from '../../storage/interfaces/storage.interface';
import type { IStorageService } from '../../storage/interfaces/storage.interface';
import { hashSha256DoStream } from './hash-conteudo';

export const HASH_CONTEUDO_REPOSITORY = 'HASH_CONTEUDO_REPOSITORY';

export interface DocumentoSemHash {
  readonly id: string;
  readonly arquivoChave: string;
}

export interface IHashConteudoRepository {
  // Documentos sem hash, em ordem de id, depois de `aposId` (paginação por chave: um
  // documento que falhou não volta na próxima página).
  listarSemHash(aposId: string | null, limite: number): Promise<DocumentoSemHash[]>;
  gravarHash(id: string, hash: string): Promise<void>;
}

@Injectable()
export class HashConteudoRepository implements IHashConteudoRepository {
  constructor(@InjectRepository(Document) private readonly repo: Repository<Document>) {}

  async listarSemHash(aposId: string | null, limite: number): Promise<DocumentoSemHash[]> {
    return this.repo.find({
      select: { id: true, arquivoChave: true },
      where: aposId === null ? { hashSha256: IsNull() } : { hashSha256: IsNull(), id: MoreThan(aposId) },
      order: { id: 'ASC' },
      take: limite,
    });
  }

  async gravarHash(id: string, hash: string): Promise<void> {
    // Só preenche: nunca sobrescreve um hash já gravado.
    await this.repo.update({ id, hashSha256: IsNull() }, { hashSha256: hash });
  }
}

export interface ResultadoBackfillHash {
  readonly calculados: number;
  readonly falhas: number;
}

const LOTE_PADRAO = 50;

// Backfill do hash SHA-256 dos documentos protocolados antes do #45: a migração não alcança
// o Storage, então a API calcula o hash lendo o Conteúdo, ao subir, em segundo plano.
// Idempotente — só toca documentos ainda sem hash; falhas ficam para a próxima subida.
@Injectable()
export class HashConteudoBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HashConteudoBackfillService.name);

  constructor(
    @Inject(HASH_CONTEUDO_REPOSITORY)
    private readonly repository: IHashConteudoRepository,
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  onApplicationBootstrap(): void {
    // Não segura a subida da API.
    void this.executar().catch((error: unknown) => {
      this.logger.warn(`Backfill do hash interrompido: ${String(error)}`);
    });
  }

  async executar(lote: number = LOTE_PADRAO): Promise<ResultadoBackfillHash> {
    let calculados = 0;
    let falhas = 0;
    let aposId: string | null = null;

    for (;;) {
      const pagina = await this.repository.listarSemHash(aposId, lote);
      if (pagina.length === 0) break;
      for (const documento of pagina) {
        try {
          const stream = await this.storageService.getStream(documento.arquivoChave);
          await this.repository.gravarHash(documento.id, await hashSha256DoStream(stream));
          calculados += 1;
        } catch (error) {
          falhas += 1;
          this.logger.warn(
            `Hash do documento ${documento.id} não calculado (Conteúdo ilegível no Storage): ${String(error)}`,
          );
        }
      }
      aposId = pagina[pagina.length - 1]?.id ?? null;
    }

    if (calculados > 0 || falhas > 0) {
      this.logger.log(`Backfill do hash: ${calculados} calculado(s), ${falhas} falha(s)`);
    }
    return { calculados, falhas };
  }
}
