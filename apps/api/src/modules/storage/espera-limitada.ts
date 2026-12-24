import { Transform } from 'node:stream';
import type { TransformCallback } from 'node:stream';

export class StorageSemRespostaError extends Error {
  // Mesmo nome que o SDK dá aos seus timeouts: quem trata não precisa distinguir
  override readonly name = 'TimeoutError';

  constructor(limiteMs: number) {
    super(`o Storage ficou ${limiteMs} ms sem responder`);
  }
}

// Repassa o Conteúdo e falha se o Storage demorar a entregar o próximo pedaço. O tempo só
// corre enquanto quem lê está esperando: a lentidão do leitor não conta.
export class EsperaLimitada extends Transform {
  private prazo: NodeJS.Timeout | undefined;

  constructor(private readonly limiteMs: number) {
    super();
  }

  // Chamado quando quem lê quer mais e não há nada pronto para entregar
  override _read(tamanho: number): void {
    clearTimeout(this.prazo);
    this.prazo = setTimeout(
      () => this.destroy(new StorageSemRespostaError(this.limiteMs)),
      this.limiteMs,
    );
    super._read(tamanho);
  }

  override _transform(pedaco: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    clearTimeout(this.prazo);
    callback(null, pedaco);
  }

  // O Storage entregou tudo: daqui em diante só falta quem lê
  override _flush(callback: TransformCallback): void {
    clearTimeout(this.prazo);
    callback();
  }

  override _destroy(erro: Error | null, callback: (erro?: Error | null) => void): void {
    clearTimeout(this.prazo);
    super._destroy(erro, callback);
  }
}
