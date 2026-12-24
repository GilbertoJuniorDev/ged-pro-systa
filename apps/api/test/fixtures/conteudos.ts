/** Conteúdos mínimos de cada tipo aceito, e os contêineres para montar variações deles. */

export const TIPO = {
  PDF: 'application/pdf',
  DOC: 'application/msword',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  XLS: 'application/vnd.ms-excel',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  JPEG: 'image/jpeg',
  PNG: 'image/png',
  TEXTO: 'text/plain',
} as const;

/** PDF mínimo; `texto` distingue um do outro. */
export const pdf = (texto = ''): Buffer => Buffer.from(`%PDF-1.4\n%${texto}\n%%EOF\n`);

/** ZIP sem compressão com as entradas nomeadas, na ordem dada. */
export function zip(nomes: readonly string[], comentario = ''): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let posicao = 0;
  for (const nome of nomes) {
    const bytes = Buffer.from(nome);
    const local = Buffer.alloc(30);
    local.write('PK\x03\x04', 'latin1');
    local.writeUInt16LE(bytes.length, 26);
    const central = Buffer.alloc(46);
    central.write('PK\x01\x02', 'latin1');
    central.writeUInt16LE(bytes.length, 28);
    central.writeUInt32LE(posicao, 42);
    locais.push(local, bytes);
    centrais.push(central, bytes);
    posicao += local.length + bytes.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.write('PK\x05\x06', 'latin1');
  fim.writeUInt16LE(nomes.length, 8);
  fim.writeUInt16LE(nomes.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(posicao, 16);
  fim.writeUInt16LE(Buffer.byteLength(comentario), 20);
  return Buffer.concat([...locais, diretorio, fim, Buffer.from(comentario)]);
}

/** Contêiner OLE: cabeçalho, uma tabela de alocação e o diretório com os streams nomeados. */
export function ole(streams: readonly string[]): Buffer {
  const cabecalho = Buffer.alloc(512, 0xff);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(cabecalho);
  cabecalho.fill(0, 8, 76);
  cabecalho.writeUInt16LE(3, 26);
  cabecalho.writeUInt16LE(0xfffe, 28);
  cabecalho.writeUInt16LE(9, 30);
  cabecalho.writeUInt16LE(6, 32);
  cabecalho.writeUInt32LE(1, 44);
  cabecalho.writeUInt32LE(1, 48);
  cabecalho.writeUInt32LE(0, 76);
  const alocacao = Buffer.alloc(512, 0xff);
  alocacao.writeUInt32LE(0xfffffffd, 0);
  alocacao.writeUInt32LE(0xfffffffe, 4);
  const diretorio = ['Root Entry', ...streams].map((nome, indice) => {
    const entrada = Buffer.alloc(128);
    entrada.write(nome, 'utf16le');
    entrada.writeUInt16LE((nome.length + 1) * 2, 64);
    entrada.writeUInt8(indice === 0 ? 5 : 2, 66);
    return entrada;
  });
  return Buffer.concat([cabecalho, alocacao, ...diretorio]);
}

export const DOCX = zip(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
export const XLSX = zip(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml']);
export const DOC = ole(['1Table', 'WordDocument']);
export const XLS = ole(['Workbook']);
export const RTF = Buffer.from('{\\rtf1\\ansi Contrato}');
/** Word ou Excel novo salvo com senha: o ZIP vai cifrado dentro de um contêiner OLE. */
export const OFFICE_COM_SENHA = ole(['EncryptionInfo', 'EncryptedPackage']);
export const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
export const EXECUTAVEL = Buffer.concat([Buffer.from('MZ\x90\0\x03\0\0\0', 'latin1'), Buffer.alloc(56)]);
