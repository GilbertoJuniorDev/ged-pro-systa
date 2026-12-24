import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { EsperaLimitada, StorageSemRespostaError } from './espera-limitada';

const LIMITE_MS = 50;

function leitorQueParaPor(ms: number, recebidos: Buffer[]): Writable {
  return new Writable({
    highWaterMark: 1,
    write(pedaco: Buffer, _encoding, callback) {
      recebidos.push(pedaco);
      setTimeout(callback, ms);
    },
  });
}

// Como numa conexão real, o fim chega um pouco depois do último pedaço
function origemQueTerminaDepois(pedacos: readonly Buffer[], atrasoMs: number): Readable {
  const origem = new Readable({ read: () => undefined });
  for (const pedaco of pedacos) origem.push(pedaco);
  setTimeout(() => origem.push(null), atrasoMs);
  return origem;
}

describe('EsperaLimitada', () => {
  it('should deliver everything when the reader pauses past the limit after the source has ended', async () => {
    const recebidos: Buffer[] = [];
    const conteudo = [Buffer.alloc(1_000, 1), Buffer.alloc(10, 2)];

    await pipeline(
      origemQueTerminaDepois(conteudo, LIMITE_MS / 5),
      new EsperaLimitada(LIMITE_MS),
      leitorQueParaPor(LIMITE_MS * 4, recebidos),
    );

    expect(Buffer.concat(recebidos).equals(Buffer.concat(conteudo))).toBe(true);
  });

  it('should fail when the source stops delivering while the reader waits', async () => {
    const recebidos: Buffer[] = [];
    const paradoNoMeio = new Readable({ read: () => undefined });
    paradoNoMeio.push(Buffer.from('início'));

    await expect(
      pipeline(paradoNoMeio, new EsperaLimitada(LIMITE_MS), leitorQueParaPor(0, recebidos)),
    ).rejects.toBeInstanceOf(StorageSemRespostaError);
    expect(Buffer.concat(recebidos).toString()).toBe('início');
  });
});
