import { inflateSync } from 'node:zlib';

// WinAnsi, de 0x80 a 0x9f. À mão: o `TextDecoder` de algumas versões do Node lê estes bytes como Latin-1.
const ALEM_DO_LATIN1 = [...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'];

/** O texto de um PDF do pdfkit com as fontes padrão, uma linha por trecho desenhado, e quantas páginas tem. */
export function lerPdf(pdf: Buffer): { readonly texto: string; readonly paginas: number } {
  const cru = pdf.toString('latin1');
  const trechos: string[] = [];
  for (const [, conteudo = ''] of cru.matchAll(/\/FlateDecode\s*>>\s*stream\n([\s\S]*?)\nendstream/g)) {
    const desenho = inflateSync(Buffer.from(conteudo, 'latin1')).toString('latin1');
    for (const [, trecho = ''] of desenho.matchAll(/\[(.*?)\] TJ/g)) {
      const hex = [...trecho.matchAll(/<([0-9a-f]*)>/g)].map(([, bytes]) => bytes).join('');
      trechos.push([...Buffer.from(hex, 'hex')].map((byte) => ALEM_DO_LATIN1[byte - 0x80] ?? String.fromCharCode(byte)).join(''));
    }
  }
  return { texto: trechos.join('\n'), paginas: [...cru.matchAll(/\/Type \/Page\n/g)].length };
}
