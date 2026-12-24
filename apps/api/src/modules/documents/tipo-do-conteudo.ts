import { BadRequestException } from '@nestjs/common';

interface TipoDeConteudo {
  /** Como o tipo aparece para o usuário. */
  readonly nome: string;
  readonly confere: (conteudo: Buffer) => boolean;
}

/**
 * Tipos de Conteúdo aceitos ao Protocolar, cada um com a conferência pelo próprio conteúdo: o nome
 * e o tipo declarados no envio não provam nada. Um tipo novo entra só aqui.
 */
const TIPOS_DE_CONTEUDO: ReadonlyMap<string, TipoDeConteudo> = new Map([
  ['application/pdf', { nome: 'PDF', confere: ehPdf }],
  [
    'application/msword',
    // O Word também grava e abre RTF com a extensão .doc.
    {
      nome: 'Word (.doc)',
      confere: (c: Buffer) => temStreamOle(c, ['worddocument']) || ehRtf(c),
    },
  ],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    { nome: 'Word (.docx)', confere: (c: Buffer) => ehOfficeNovo(c, 'word/') },
  ],
  [
    'application/vnd.ms-excel',
    // `Book` é o Excel 95 e anteriores.
    {
      nome: 'Excel (.xls)',
      confere: (c: Buffer) => temStreamOle(c, ['workbook', 'book']) || ehPlanilhaEmTexto(c),
    },
  ],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    { nome: 'Excel (.xlsx)', confere: (c: Buffer) => ehOfficeNovo(c, 'xl/') },
  ],
  ['image/jpeg', { nome: 'JPEG', confere: (c: Buffer) => comecaCom(c, '\xff\xd8\xff') }],
  [
    'image/png',
    {
      nome: 'PNG',
      confere: (c: Buffer) =>
        comecaCom(c, '\x89PNG\r\n\x1a\n') && c.toString('latin1', 12, 16) === 'IHDR',
    },
  ],
  ['text/plain', { nome: 'texto', confere: ehTexto }],
]);

export function tipoDeConteudoAceito(mimeType: string): boolean {
  return TIPOS_DE_CONTEUDO.has(mimeType);
}

export function assertConteudoDoTipoDeclarado(mimeType: string, conteudo: Buffer): void {
  const tipo = TIPOS_DE_CONTEUDO.get(mimeType);
  if (!tipo) throw new BadRequestException('Tipo de arquivo não permitido');
  if (!tipo.confere(conteudo)) {
    throw new BadRequestException(
      `O conteúdo do documento não é do tipo informado: ${tipo.nome}. ` +
        'Abra-o no programa em que foi criado, salve no formato certo e envie de novo.',
    );
  }
}

function comecaCom(conteudo: Buffer, assinatura: string): boolean {
  return conteudo.toString('latin1', 0, assinatura.length) === assinatura;
}

const CABECALHO_PDF = '%PDF-';
const MAXIMO_ANTES_DO_CABECALHO_PDF = 1024;

/** Leitores de PDF toleram bytes antes do cabeçalho; os de um executável, aqui não. */
function ehPdf(conteudo: Buffer): boolean {
  if (comecaCom(conteudo, 'MZ') || comecaCom(conteudo, '\x7fELF')) return false;
  return conteudo
    .subarray(0, MAXIMO_ANTES_DO_CABECALHO_PDF + CABECALHO_PDF.length)
    .includes(CABECALHO_PDF);
}

/**
 * Sem caractere nulo. Em UTF-16, que o Bloco de Notas grava com BOM, o byte nulo é metade de um
 * caractere comum, então lá o que não pode haver é o caractere nulo inteiro.
 */
function ehTexto(conteudo: Buffer): boolean {
  const utf16 = comecaCom(conteudo, '\xff\xfe') || comecaCom(conteudo, '\xfe\xff');
  return !conteudo.includes('\0', 0, utf16 ? 'utf16le' : 'latin1');
}

function ehRtf(conteudo: Buffer): boolean {
  return comecaCom(conteudo, '{\\rtf');
}

/**
 * Relatórios de outros sistemas saem como .xls contendo uma tabela HTML ou XML, ou um CSV, e o
 * Excel os abre. O CSV não tem assinatura: vale qualquer texto que não seja de outro tipo aceito.
 */
function ehPlanilhaEmTexto(conteudo: Buffer): boolean {
  return conteudo.length > 0 && ehTexto(conteudo) && !ehPdf(conteudo) && !ehRtf(conteudo);
}

const ENTRADA_OLE = 128;
const STREAM_OLE = 2;

/**
 * Contêiner OLE com um stream de algum desses nomes (em minúsculas). Só a assinatura não basta:
 * instaladores e mensagens do Outlook também são OLE. As entradas do diretório têm 128 bytes e
 * ficam alinhadas a eles, então uma passada pelo conteúdo as encontra sem seguir ponteiros.
 */
function temStreamOle(conteudo: Buffer, nomes: readonly string[]): boolean {
  if (!comecaCom(conteudo, '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1')) return false;
  // Tamanho em bytes, com o terminador, como a entrada o guarda.
  const tamanhos = nomes.map((nome) => (nome.length + 1) * 2);
  for (let inicio = 512; inicio + ENTRADA_OLE <= conteudo.length; inicio += ENTRADA_OLE) {
    if (conteudo[inicio + 66] !== STREAM_OLE) continue;
    const tamanho = conteudo.readUInt16LE(inicio + 64);
    if (!tamanhos.includes(tamanho)) continue;
    const nome = conteudo.toString('utf16le', inicio, inicio + tamanho - 2).toLowerCase();
    if (nomes.includes(nome)) return true;
  }
  return false;
}

/** Word ou Excel novo: ZIP com as partes do Office em `pasta`, ou, com senha, cifrado num OLE. */
function ehOfficeNovo(conteudo: Buffer, pasta: string): boolean {
  if (temStreamOle(conteudo, ['encryptedpackage'])) return true;
  let temTipos = false;
  let temPasta = false;
  for (const nome of nomesNoZip(conteudo)) {
    temTipos ||= nome === '[content_types].xml';
    temPasta ||= nome.startsWith(pasta);
    if (temTipos && temPasta) return true;
  }
  return false;
}

const FIM_DO_ZIP = 22;
const ENTRADA_DO_ZIP = 46;
const MAXIMO_DO_COMENTARIO = 0xffff;
const MAXIMO_DE_ENTRADAS = 0xffff;
const MAXIMO_DO_NOME_LIDO = 32;

/**
 * Início do nome de cada entrada, em minúsculas e com `/`, pelo diretório central: não depende da
 * ordem das entradas nem de descompactar nada. Lê no máximo o que um ZIP comum pode ter.
 */
function* nomesNoZip(conteudo: Buffer): Generator<string> {
  if (!comecaCom(conteudo, 'PK\x03\x04')) return;
  const cauda = Math.max(0, conteudo.length - FIM_DO_ZIP - MAXIMO_DO_COMENTARIO);
  const fim = cauda + conteudo.subarray(cauda).lastIndexOf('PK\x05\x06', undefined, 'latin1');
  if (fim < cauda || fim + FIM_DO_ZIP > conteudo.length) return;

  let entrada = conteudo.readUInt32LE(fim + 16);
  for (let lidas = 0; lidas < MAXIMO_DE_ENTRADAS && entrada + ENTRADA_DO_ZIP <= fim; lidas += 1) {
    if (conteudo.toString('latin1', entrada, entrada + 4) !== 'PK\x01\x02') return;
    const nome = entrada + ENTRADA_DO_ZIP;
    const tamanho = conteudo.readUInt16LE(entrada + 28);
    yield conteudo
      .toString('latin1', nome, nome + Math.min(tamanho, MAXIMO_DO_NOME_LIDO))
      .replaceAll('\\', '/')
      .replace(/^\//, '')
      .toLowerCase();
    entrada =
      nome + tamanho + conteudo.readUInt16LE(entrada + 30) + conteudo.readUInt16LE(entrada + 32);
  }
}
