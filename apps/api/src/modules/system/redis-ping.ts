import { createClient } from 'redis';

export interface RedisPinger {
  ping(): Promise<string>;
}

const TIMEOUT_MS = 2000;

/**
 * Consulta do estado do Redis. Cada uma abre e fecha a própria conexão, sem reconectar: com o
 * Redis fora do ar, responde logo que falhou em vez de esperar ele voltar. O prazo cobre também o
 * Redis que aceita a conexão e não responde (travado ou pausado).
 */
export function createRedisPinger(url: string): RedisPinger {
  return {
    async ping() {
      const client = createClient({
        url,
        socket: { connectTimeout: TIMEOUT_MS, reconnectStrategy: false },
      });
      client.on('error', () => undefined); // a falha já chega por `connect` ou `ping`
      let timer: NodeJS.Timeout | undefined;
      const expired = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Redis não respondeu a tempo')), TIMEOUT_MS);
      });
      try {
        return await Promise.race([client.connect().then(() => client.ping()), expired]);
      } finally {
        clearTimeout(timer);
        if (client.isOpen) await client.disconnect();
      }
    },
  };
}
