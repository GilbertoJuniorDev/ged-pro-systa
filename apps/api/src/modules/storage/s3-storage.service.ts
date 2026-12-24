import type { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { pipeline, Readable } from 'node:stream';
import { buildContentDisposition } from './content-disposition';
import { EsperaLimitada, StorageSemRespostaError } from './espera-limitada';
import type { IStorageService, SaveFileInput, SavedFile } from './interfaces/storage.interface';

export interface LimitesDoStorage {
  readonly conexaoMs: number; // para estabelecer cada conexão
  readonly semRespostaMs: number; // sem o Storage avançar quando é a vez dele
  readonly leitorParadoMs: number; // sem quem lê o Conteúdo consumir nada
}

const LIMITES_DO_STORAGE = {
  conexaoMs: 5_000,
  semRespostaMs: 30_000,
  // Entre uma leitura e outra de um cliente lento, a conexão com o Storage fica parada:
  // os buffers de rede somam alguns MB, que a 50 KB/s já levam mais de 30 s.
  leitorParadoMs: 120_000,
} as const satisfies LimitesDoStorage;

export class S3StorageService implements IStorageService {
  // Um cliente por sentido, cada um com seu limite de inatividade e suas conexões:
  // downloads lentos não ocupam as conexões de quem protocola.
  private readonly escrita: S3Client;
  private readonly leitura: S3Client;
  private readonly bucket: string;

  constructor(
    configService: ConfigService,
    private readonly limites: LimitesDoStorage = LIMITES_DO_STORAGE,
  ) {
    this.bucket = configService.getOrThrow<string>('S3_BUCKET');

    const accessKeyId = configService.get<string>('S3_ACCESS_KEY_ID');
    const secretAccessKey = configService.get<string>('S3_SECRET_ACCESS_KEY');

    const config = {
      region: configService.getOrThrow<string>('S3_REGION'),
      // Endpoint custom só para provedores compatíveis (MinIO, R2, Wasabi)
      endpoint: configService.get<string>('S3_ENDPOINT'),
      forcePathStyle: configService.get<boolean>('S3_FORCE_PATH_STYLE') ?? false,
      // Sem par explícito, o SDK usa a cadeia padrão de credenciais
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    } satisfies S3ClientConfig;

    // `connectionTimeout` e `socketTimeout` interrompem a requisição. `requestTimeout` não é
    // usado: sozinho ele só avisa, e conta o tempo total, o que cortaria um envio lento.
    this.escrita = new S3Client({
      ...config,
      requestHandler: { connectionTimeout: limites.conexaoMs, socketTimeout: limites.semRespostaMs },
    });
    // Última etapa antes do envio, refeita a cada tentativa: assinatura e checksum já foram
    // calculados sobre o Buffer inteiro
    this.escrita.middlewareStack.add(
      (next) => (args) => next({ ...args, request: comCorpoEmPedacos(args.request) }),
      { step: 'deserialize', priority: 'low', name: 'corpoEmPedacos' },
    );
    this.leitura = new S3Client({
      ...config,
      requestHandler: { connectionTimeout: limites.conexaoMs, socketTimeout: limites.leitorParadoMs },
    });
  }

  async save(input: SaveFileInput): Promise<SavedFile> {
    const chave = buildChave(new Date());

    await this.escrita.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: chave,
        Body: input.buffer,
        ContentType: input.mimeType,
        ContentDisposition: buildContentDisposition(input.originalName),
      }),
    );

    return { chave, tamanho: input.buffer.length };
  }

  async getStream(chave: string): Promise<NodeJS.ReadableStream> {
    const body = await this.abrirConteudo(chave);

    // Em Node o SDK entrega o Body como Readable; o tipo é uma união que também
    // cobre Blob/ReadableStream do browser, por isso a checagem explícita
    if (!(body instanceof Readable)) {
      throw new Error(`Storage não retornou um stream legível para a Chave ${chave}`);
    }
    // Quem lê recebe o erro pelo próprio stream; o callback é só exigência do `pipeline`
    return pipeline(body, new EsperaLimitada(this.limites.semRespostaMs), () => undefined);
  }

  // O prazo vale até a resposta começar, somadas as novas tentativas do SDK
  private async abrirConteudo(chave: string): Promise<GetObjectCommandOutput['Body']> {
    const semResposta = new StorageSemRespostaError(this.limites.semRespostaMs);
    const controle = new AbortController();
    const prazo = setTimeout(() => controle.abort(semResposta), this.limites.semRespostaMs);
    try {
      const resposta = await this.leitura.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: chave }),
        { abortSignal: controle.signal },
      );
      return resposta.Body;
    } catch (error) {
      throw controle.signal.aborted ? semResposta : error;
    } finally {
      clearTimeout(prazo);
    }
  }

  async delete(chave: string): Promise<void> {
    try {
      // Sem VersionId: com versioning ligado isso cria um delete marker e a versão
      // atual vira não-corrente (expirada pelo lifecycle do bucket)
      await this.escrita.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: chave }));
    } catch (error) {
      // delete precisa ser idempotente (contrato de IStorageService)
      if (isNotFoundError(error)) return;
      throw error;
    }
  }
}

const TAMANHO_DO_PEDACO = 64 * 1024;

// Enviado de uma vez só, um corpo grande não conta como atividade enquanto avança, e o
// `socketTimeout` cortaria o envio. Em pedaços, cada um que sai renova o limite.
function comCorpoEmPedacos(request: unknown): unknown {
  if (typeof request !== 'object' || request === null) return request;
  if (!('body' in request) || !Buffer.isBuffer(request.body)) return request;
  return { ...request, body: Readable.from(emPedacos(request.body)) };
}

function* emPedacos(conteudo: Buffer): Generator<Buffer> {
  for (let inicio = 0; inicio < conteudo.length; inicio += TAMANHO_DO_PEDACO) {
    yield conteudo.subarray(inicio, inicio + TAMANHO_DO_PEDACO);
  }
}

function isNotFoundError(error: unknown): boolean {
  if (error instanceof NoSuchKey) return true;
  return error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;
}

function buildChave(now: Date): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `documentos/${yyyy}/${mm}/${randomUUID()}`;
}
