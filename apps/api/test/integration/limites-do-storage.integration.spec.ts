import { randomBytes } from 'node:crypto';
import * as dns from 'node:dns';
import type { RequestListener } from 'node:http';
import { once } from 'node:events';
import type { Readable } from 'node:stream';
import { setTimeout as esperar } from 'node:timers/promises';
import { crc32 } from 'node:zlib';
import type { LimitesDoStorage } from '@/modules/storage/s3-storage.service';
import { criarStorage, type StorageDeTeste, storageComServidor } from '../fakes/storage.fakes';

const MB = 1024 * 1024;
const LIMITES: LimitesDoStorage = { conexaoMs: 150, semRespostaMs: 400, leitorParadoMs: 60_000 };
const ARQUIVO = { originalName: 'a.pdf', mimeType: 'application/pdf' };

function crc32Base64(conteudo: Buffer): string {
  const soma = Buffer.alloc(4);
  soma.writeUInt32BE(crc32(conteudo));
  return soma.toString('base64');
}

// Com o checksum, como o S3 e o MinIO respondem: o SDK envolve o corpo para conferi-lo.
function entregar(conteudo: Buffer, ate = conteudo.length): RequestListener {
  return (_req, res) => {
    res.writeHead(200, {
      'content-length': conteudo.length,
      'x-amz-checksum-crc32': crc32Base64(conteudo),
    });
    res.write(conteudo.subarray(0, ate));
    if (ate === conteudo.length) res.end();
  };
}

const nuncaResponder: RequestListener = () => undefined;

describe('Limites de espera do Storage (integration)', () => {
  let servidor: StorageDeTeste | undefined;

  async function subir(
    responder: RequestListener,
    limites: Partial<LimitesDoStorage> = {},
  ): Promise<StorageDeTeste> {
    servidor = await storageComServidor(responder, { ...LIMITES, ...limites });
    return servidor;
  }

  afterEach(async () => {
    jest.restoreAllMocks();
    await servidor?.fechar();
    servidor = undefined;
  });

  describe('when the connection is never established', () => {
    // Sem resposta do DNS, o socket fica em "conectando", como num endereço que não responde
    const storage = criarStorage('http://storage.test', { ...LIMITES, semRespostaMs: 60_000 });

    beforeEach(() => {
      jest.spyOn(dns, 'lookup').mockImplementation((() => undefined) as unknown as typeof dns.lookup);
    });

    it.each([
      ['save', () => storage.save({ buffer: Buffer.from('x'), ...ARQUIVO })],
      ['save a large Conteúdo', () => storage.save({ buffer: Buffer.alloc(3 * MB), ...ARQUIVO })],
      ['getStream', () => storage.getStream('chave')],
      ['delete', () => storage.delete('chave')],
    ])('should fail on %s', async (_operacao, executar) => {
      await expect(executar()).rejects.toMatchObject({ name: 'TimeoutError' });
    });
  });

  describe('when the Storage accepts the connection and never answers', () => {
    it.each([
      ['save', (s: StorageDeTeste) => s.storage.save({ buffer: Buffer.from('x'), ...ARQUIVO })],
      ['getStream', (s: StorageDeTeste) => s.storage.getStream('chave')],
      ['delete', (s: StorageDeTeste) => s.storage.delete('chave')],
    ])('should fail on %s and close the connection', async (_operacao, executar) => {
      const s = await subir(nuncaResponder);

      await expect(executar(s)).rejects.toMatchObject({ name: 'TimeoutError' });

      await esperar(50);
      expect(s.conexoes.size).toBe(0);
    });
  });

  it('should fail the stream and close the connection when the Storage stops midway', async () => {
    const s = await subir(entregar(Buffer.alloc(MB), MB / 2));

    const lerTudo = async () => {
      for await (const _parte of await s.storage.getStream('chave')) void _parte;
    };
    await expect(lerTudo()).rejects.toMatchObject({ name: 'TimeoutError' });

    await esperar(50);
    expect(s.conexoes.size).toBe(0);
  });

  it('should keep the connection while a slow reader makes progress', async () => {
    const conteudo = randomBytes(12 * MB);
    const s = await subir(entregar(conteudo), { semRespostaMs: 200 });

    const recebido: Buffer[] = [];
    let desdeAPausa = 0;
    for await (const parte of await s.storage.getStream('chave')) {
      recebido.push(Buffer.from(parte as Buffer));
      desdeAPausa += parte.length;
      if (desdeAPausa < 2 * MB) continue;
      desdeAPausa = 0;
      // Mais que o limite de espera pelo Storage, que enquanto isso não tem como avançar
      await esperar(500);
    }

    expect(Buffer.concat(recebido).equals(conteudo)).toBe(true);
  });

  it('should close the connection when the reader stops for too long', async () => {
    const s = await subir(entregar(Buffer.alloc(40 * MB)), { leitorParadoMs: 500 });

    const conteudo = await s.storage.getStream('chave');
    const [erro] = await once(conteudo, 'error');

    expect(erro).toMatchObject({ name: 'TimeoutError' });
    await esperar(50);
    expect(s.conexoes.size).toBe(0);
  });

  it('should close the connection when the reader gives up', async () => {
    const s = await subir(entregar(Buffer.alloc(40 * MB)));

    const conteudo = (await s.storage.getStream('chave')) as Readable;
    await once(conteudo, 'readable');
    expect(s.conexoes.size).toBe(1);
    conteudo.destroy();

    await esperar(50);
    expect(s.conexoes.size).toBe(0);
  });

  it('should not interrupt a large save while the Storage keeps receiving', async () => {
    const buffer = randomBytes(25 * MB);
    let recebido = 0;
    let desdeAPausa = 0;
    // Recebe 1 MB a cada 100 ms: avança sempre, mas leva muito mais que o limite
    const s = await subir(
      (req, res) => {
        req.on('data', (parte: Buffer) => {
          recebido += parte.length;
          desdeAPausa += parte.length;
          if (desdeAPausa < MB) return;
          desdeAPausa = 0;
          req.pause();
          setTimeout(() => req.resume(), 100);
        });
        req.on('end', () => res.end());
      },
      { semRespostaMs: 500 },
    );

    const inicio = Date.now();
    await s.storage.save({ buffer, ...ARQUIVO });

    expect(recebido).toBe(buffer.length);
    expect(Date.now() - inicio).toBeGreaterThan(1_500);
  });
});
