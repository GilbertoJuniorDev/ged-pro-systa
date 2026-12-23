import { createServer, type AddressInfo, type Server } from 'node:net';
import { createRedisPinger } from './redis-ping';

/** Responde `+PONG` a cada comando, como um Redis mínimo. */
function fakeRedis(): Promise<Server> {
  const server = createServer((socket) => {
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      for (const _ of chunk.toString().matchAll(/^\*\d+\r$/gm)) socket.write('+PONG\r\n');
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const urlOf = (server: Server) => `redis://127.0.0.1:${(server.address() as AddressInfo).port}`;

describe('createRedisPinger', () => {
  let server: Server;

  beforeEach(async () => {
    server = await fakeRedis();
  });

  afterEach(() => {
    server.close();
  });

  it('should answer when Redis is up, on every check', async () => {
    const pinger = createRedisPinger(urlOf(server));

    await expect(pinger.ping()).resolves.toBe('PONG');
    await expect(pinger.ping()).resolves.toBe('PONG');
  });

  it('should fail quickly, instead of waiting for Redis to come back, when it is down', async () => {
    const url = urlOf(server);
    await new Promise((resolve) => server.close(resolve));

    await expect(createRedisPinger(url).ping()).rejects.toThrow();
  });

  it('should give up and close the connection when Redis accepts it but never answers', async () => {
    let closed: Promise<void> | undefined;
    const silent = createServer((socket) => {
      socket.on('error', () => undefined).resume();
      closed = new Promise((resolve) => socket.on('close', () => resolve()));
    });
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));

    await expect(createRedisPinger(urlOf(silent)).ping()).rejects.toThrow('Redis não respondeu a tempo');
    await closed;
    await new Promise((resolve) => silent.close(resolve));
  });
});
