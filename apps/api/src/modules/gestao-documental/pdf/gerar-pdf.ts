import PDFDocument = require('pdfkit');

export interface ColunaDoPdf {
  readonly titulo: string;
  /** Fração da largura da tabela; a soma das colunas é 1. */
  readonly largura: number;
}

export interface LinhaDoPdf {
  readonly celulas: readonly string[];
  /** Um Documento, abaixo do Dossiê em que está. */
  readonly detalhe?: boolean;
}

export interface ConteudoDoPdf {
  readonly titulo: string;
  readonly empresa: string | null;
  readonly cnpj: string | null;
  readonly dados: readonly (readonly [rotulo: string, valor: string])[];
  readonly paragrafos?: readonly string[];
  readonly colunas: readonly ColunaDoPdf[];
  readonly linhas: readonly LinhaDoPdf[];
  readonly notas: readonly string[];
  /** Nome e cargo de quem assina. */
  readonly assinaturas?: readonly (readonly [nome: string, cargo: string])[];
}

const RODAPE = '© 2026 Systa Marketing e Tecnologia';
const MARGEM = 40;
const ALTURA_DO_RODAPE = 24;
const RESPIRO = 4;
const NORMAL = 'Helvetica';
const NEGRITO = 'Helvetica-Bold';

// O que as fontes padrão do PDF desenham (WinAnsi), além de ASCII e Latin-1.
const ALEM_DO_LATIN1 = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

/** Um caractere sem desenho na fonte sai como "?", em vez de estragar a linha inteira. */
const desenhavel = (texto: string): string =>
  [...texto.normalize('NFC').replace(/\s+/g, ' ')]
    .map((c) => (/[\x20-\x7e\xa0-\xff]/.test(c) || ALEM_DO_LATIN1.includes(c) ? c : '?'))
    .join('');

/** A4 deitado, com o cabeçalho da tabela repetido e o rodapé em todas as páginas. */
export function gerarPdf(conteudo: ConteudoDoPdf): Promise<Buffer> {
  const pdf = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: MARGEM, left: MARGEM, right: MARGEM, bottom: MARGEM + ALTURA_DO_RODAPE },
    bufferPages: true,
    lang: 'pt-BR',
    info: { Title: conteudo.titulo, Author: RODAPE },
  });
  const pedacos: Buffer[] = [];
  const pronto = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', (pedaco: Buffer) => pedacos.push(pedaco));
    pdf.on('end', () => resolve(Buffer.concat(pedacos)));
    pdf.on('error', reject);
  });
  escreverCabecalho(pdf, conteudo);
  escreverTabela(pdf, conteudo);
  escreverNotas(pdf, conteudo.notas);
  escreverAssinaturas(pdf, conteudo.assinaturas ?? []);
  escreverRodapes(pdf);
  pdf.end();
  return pronto;
}

const larguraUtil = (pdf: PDFKit.PDFDocument): number => pdf.page.width - 2 * MARGEM;
const fimDaPagina = (pdf: PDFKit.PDFDocument): number => pdf.page.height - pdf.page.margins.bottom;

function garantirEspaco(pdf: PDFKit.PDFDocument, altura: number): boolean {
  if (pdf.y + altura <= fimDaPagina(pdf)) return false;
  pdf.addPage();
  return true;
}

function escreverCabecalho(pdf: PDFKit.PDFDocument, { titulo, empresa, cnpj, dados, paragrafos = [] }: ConteudoDoPdf): void {
  const quem = [empresa, cnpj && `CNPJ ${cnpj}`].filter(Boolean).join(' · ');
  if (quem) pdf.font(NORMAL).fontSize(10).text(desenhavel(quem));
  pdf.font(NEGRITO).fontSize(16).text(desenhavel(titulo)).moveDown(0.5);
  pdf.fontSize(9);
  for (const [rotulo, valor] of dados) {
    pdf.font(NEGRITO).text(desenhavel(`${rotulo}: `), { continued: true }).font(NORMAL).text(desenhavel(valor));
  }
  for (const paragrafo of paragrafos) pdf.moveDown(0.5).font(NORMAL).fontSize(10).text(desenhavel(paragrafo));
  pdf.moveDown(1);
}

function escreverTabela(pdf: PDFKit.PDFDocument, { colunas, linhas }: ConteudoDoPdf): void {
  const larguras = colunas.map(({ largura }) => largura * larguraUtil(pdf));
  const escrever = (celulas: readonly string[], { negrito = false, recuo = 0 } = {}): void => {
    pdf.font(negrito ? NEGRITO : NORMAL).fontSize(8);
    const y = pdf.y;
    let x = MARGEM;
    let altura = 0;
    for (const [i, largura] of larguras.entries()) {
      const margem = i === 0 ? recuo : 0;
      const texto = desenhavel(celulas[i] ?? '');
      const caixa = { width: largura - 2 * RESPIRO - margem };
      altura = Math.max(altura, pdf.heightOfString(texto, caixa));
      pdf.text(texto, x + RESPIRO + margem, y + RESPIRO, caixa);
      x += largura;
    }
    pdf.x = MARGEM;
    pdf.y = y + altura + 2 * RESPIRO;
    pdf.moveTo(MARGEM, pdf.y).lineTo(MARGEM + larguraUtil(pdf), pdf.y).lineWidth(0.5).strokeColor('#bbbbbb').stroke();
  };
  const alturaDe = (celulas: readonly string[], recuo: number): number => {
    pdf.font(NORMAL).fontSize(8);
    const alturas = larguras.map((largura, i) =>
      pdf.heightOfString(desenhavel(celulas[i] ?? ''), { width: largura - 2 * RESPIRO - (i === 0 ? recuo : 0) }),
    );
    return Math.max(...alturas) + 2 * RESPIRO;
  };
  const titulos = colunas.map(({ titulo }) => titulo);
  escrever(titulos, { negrito: true });
  for (const { celulas, detalhe } of linhas) {
    const recuo = detalhe ? 12 : 0;
    if (garantirEspaco(pdf, alturaDe(celulas, recuo))) escrever(titulos, { negrito: true });
    escrever(celulas, { recuo });
  }
}

function escreverNotas(pdf: PDFKit.PDFDocument, notas: readonly string[]): void {
  pdf.moveDown(1).font(NORMAL).fontSize(9);
  for (const nota of notas) {
    const texto = desenhavel(nota);
    garantirEspaco(pdf, pdf.heightOfString(texto, { width: larguraUtil(pdf) }));
    pdf.text(texto, MARGEM, pdf.y, { width: larguraUtil(pdf) }).moveDown(0.4);
  }
}

function escreverAssinaturas(pdf: PDFKit.PDFDocument, assinaturas: readonly (readonly [string, string])[]): void {
  for (const [nome, cargo] of assinaturas) {
    garantirEspaco(pdf, 70);
    pdf.moveDown(2.5).font(NORMAL).fontSize(9).text('_'.repeat(50), MARGEM);
    pdf.text(desenhavel(nome)).text(desenhavel(cargo));
  }
}

function escreverRodapes(pdf: PDFKit.PDFDocument): void {
  const { start, count } = pdf.bufferedPageRange();
  for (let i = start; i < start + count; i += 1) {
    pdf.switchToPage(i);
    // O rodapé fica dentro da margem: com ela, o pdfkit abriria outra página.
    pdf.page.margins.bottom = 0;
    pdf.font(NORMAL).fontSize(8).fillColor('#555555');
    const y = pdf.page.height - MARGEM - 8;
    pdf.text(RODAPE, MARGEM, y, { lineBreak: false });
    pdf.text(`Página ${i - start + 1} de ${count}`, MARGEM, y, { width: larguraUtil(pdf), align: 'right', lineBreak: false });
  }
}

/** 'AAAA-MM-DD' em 'DD/MM/AAAA'. */
export const dataNoPdf = (iso: string | null): string => (iso === null ? '—' : iso.slice(0, 10).split('-').reverse().join('/'));

export const SO_O_QUE_SE_VE =
  'Este documento só identifica e conta os itens que quem o emitiu pode acessar. Pode haver outros, de acesso restrito.';
export const ACESSO_RESTRITO = 'Documento de acesso restrito';
