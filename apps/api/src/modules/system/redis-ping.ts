import { createClient } from 'redis';

export interface RedisPinger {
  ping(): Promise<string>;
}

const CONNECT_TIMEOUT_MS = 2000;

/**
 * Consulta do estado do Redis. Cada uma abre e fecha a própria conexão, sem reconectar: com o
 * Redis fora do ar, responde logo que falhou em vez de esperar ele voltar.
 */
export function createRedisPinger(url: string): RedisPinger {
  return {
    async ping() {
      const client = createClient({
        url,
        socket: { connectTimeout: CONNECT_TIMEOUT_MS, reconnectStrategy: false },
      });
      client.on('error', () => undefined); // a falha já chega por `connect` ou `ping`
      try {
        await client.connect();
        return await client.ping();
      } finally {
        if (client.isOpen) await client.disconnect();
      }
    },
  };
}
