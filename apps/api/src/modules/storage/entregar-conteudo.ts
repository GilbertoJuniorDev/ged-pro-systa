import { Logger, StreamableFile } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { pipeline, Transform } from 'node:stream';
import type { TransformCallback } from 'node:stream';
import type { Document } from '@ged/database';
import { buildContentDisposition } from './content-disposition';
import { storageIndisponivel } from './storage-indisponivel';

const logger = new Logger('EntregaDoConteudo');

// Única saída de Conteúdo para o cliente HTTP, no download interno e no do portal: ele
// recebe o Conteúdo inteiro, uma resposta de erro ou, se parte dele já saiu, a conexão é
// encerrada com erro.
export function entregarConteudo(
  res: Response,
  next: NextFunction,
  document: Pick<Document, 'id' | 'arquivoNome' | 'arquivoMimeType' | 'arquivoTamanho'>,
  conteudo: NodeJS.ReadableStream,
): StreamableFile {
  const cabecalhos = {
    'Content-Type': document.arquivoMimeType,
    'Content-Length': String(document.arquivoTamanho),
    'Content-Disposition': buildContentDisposition(document.arquivoNome),
  };
  res.set(cabecalhos);

  // `pipeline` repassa a `conferido` qualquer falha de `conteudo`, inclusive um fechamento
  // sem erro antes do fim; o callback é obrigatório, mas o tratamento fica no errorHandler.
  const conferido = pipeline(conteudo, new ConferenciaDeTamanho(document.arquivoTamanho), () => undefined);

  // Sem cliente, a conexão com o Storage é liberada na hora: fechar `conferido` fecha
  // `conteudo`. O cliente pode ter saído enquanto o Storage ainda respondia.
  if (res.destroyed) conferido.destroy();
  else res.once('close', () => conferido.destroy());

  // O tratamento padrão do Nest finaliza a resposta como se estivesse completa
  return new StreamableFile(conferido).setErrorHandler((erro) => {
    if (!res.headersSent) {
      // Nada saiu ainda: o erro segue para o AllExceptionsFilter, que responde e registra.
      for (const cabecalho of Object.keys(cabecalhos)) res.removeHeader(cabecalho);
      next(erro instanceof TamanhoDiferenteError ? erro : storageIndisponivel(erro));
      return;
    }
    logger.error(`Download do Documento ${document.id} interrompido: ${erro.message}`, erro.stack);
    res.destroy();
  });
}

// O Conteúdo guardado não é o que o Documento registra. Não é uma indisponibilidade: tentar de
// novo daria no mesmo, por isso é um erro interno.
class TamanhoDiferenteError extends Error {
  constructor(recebido: number, esperado: number) {
    super(`o Storage entregou ${recebido} bytes; o tamanho gravado é ${esperado}`);
  }
}

// Retém sempre o último pedaço até o stream terminar bem e com o tamanho esperado. Com
// Content-Length, o cliente dá o download por completo ao receber o último byte: um erro
// depois disso já não seria visto.
class ConferenciaDeTamanho extends Transform {
  private recebido = 0;
  private retido: Buffer | null = null;

  constructor(private readonly esperado: number) {
    super();
  }

  override _transform(pedaco: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.recebido += pedaco.length;
    if (this.recebido > this.esperado) {
      callback(this.tamanhoDiferente());
      return;
    }
    const anterior = this.retido;
    this.retido = pedaco;
    callback(null, anterior);
  }

  override _flush(callback: TransformCallback): void {
    if (this.recebido !== this.esperado) {
      callback(this.tamanhoDiferente());
      return;
    }
    callback(null, this.retido);
  }

  private tamanhoDiferente(): TamanhoDiferenteError {
    return new TamanhoDiferenteError(this.recebido, this.esperado);
  }
}
