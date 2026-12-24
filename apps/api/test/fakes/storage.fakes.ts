import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { ConfigService } from '@nestjs/config';
import { type LimitesDoStorage, S3StorageService } from '@/modules/storage/s3-storage.service';

export interface StorageDeTeste {
  readonly storage: S3StorageService;
  // Conexões abertas com o Storage neste momento
  readonly conexoes: ReadonlySet<Socket>;
  fechar(): Promise<void>;
}

// O adapter de verdade falando por TCP com um servidor local, que responde como o teste mandar.
export async function storageComServidor(
  responder: RequestListener,
  limites: LimitesDoStorage,
): Promise<StorageDeTeste> {
  const conexoes = new Set<Socket>();
  const servidor: Server = createServer(responder);
  servidor.on('connection', (socket: Socket) => {
    conexoes.add(socket);
    socket.once('close', () => conexoes.delete(socket));
  });
  await new Promise<void>((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const { port } = servidor.address() as AddressInfo;

  return {
    storage: criarStorage(`http://127.0.0.1:${port}`, limites),
    conexoes,
    fechar: () =>
      new Promise((resolve) => {
        servidor.close(() => resolve());
        servidor.closeAllConnections();
      }),
  };
}

export function criarStorage(endpoint: string, limites: LimitesDoStorage): S3StorageService {
  return new S3StorageService(
    new ConfigService({
      S3_BUCKET: 'ged-conteudos',
      S3_REGION: 'us-east-1',
      S3_ENDPOINT: endpoint,
      S3_FORCE_PATH_STYLE: true,
      S3_ACCESS_KEY_ID: 'chave-de-teste',
      S3_SECRET_ACCESS_KEY: 'segredo-de-teste',
    }),
    limites,
  );
}
