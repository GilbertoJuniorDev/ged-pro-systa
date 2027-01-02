import { nomeDoDocumentoPeloFicheiro } from '@ged/utils';
import { identidadeDoFicheiro } from '@/lib/envio-id';

export const EXTENSOES_ACEITAS = '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt';
export const MAX_DOCUMENTOS = 20;

const TIPOS_ACEITOS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'text/plain',
];
const TAMANHO_MAXIMO = 26_214_400; // 25MB — mesmo limite do backend

/** O que muda num documento em relação aos campos de todos. Ausente: vale o de todos. */
export interface Ajustes {
  readonly tipoDocumentalId?: string;
  readonly dataDocumento?: string;
  /** Vazia: sem validade, mesmo que os outros tenham. */
  readonly validade?: string;
}

export interface DocumentoEscolhido {
  readonly id: string;
  readonly file: File;
  /** Só com mais de um: sozinho, o documento usa o nome do formulário. */
  readonly nome: string;
  readonly ajustes: Ajustes;
}

function motivoDaRecusa(file: File): string | null {
  if (file.size > TAMANHO_MAXIMO) return 'Documento maior que 25MB. Escolha um documento menor.';
  if (!TIPOS_ACEITOS.includes(file.type)) {
    return 'Tipo de documento não permitido. Use PDF, Word, Excel, imagens ou texto.';
  }
  return null;
}

function motivoDaRepeticao(id: string, atuais: readonly DocumentoEscolhido[], registrados: readonly string[]): string | null {
  if (registrados.includes(id)) return 'Já foi protocolado.';
  return atuais.some((documento) => documento.id === id) ? 'Já foi escolhido.' : null;
}

/** Junta os aceitos aos que já estavam. Cada recusado sai com o motivo, sem levar os outros. */
export function juntarDocumentos(
  atuais: readonly DocumentoEscolhido[],
  novos: readonly File[],
  registrados: readonly string[] = [],
): { readonly documentos: readonly DocumentoEscolhido[]; readonly recusas: readonly string[] } {
  const documentos = [...atuais];
  const recusas: string[] = [];
  const semLugar: File[] = [];
  for (const file of novos) {
    const id = identidadeDoFicheiro(file);
    const motivo = motivoDaRepeticao(id, documentos, registrados) ?? motivoDaRecusa(file);
    if (motivo !== null) recusas.push(`${file.name}: ${motivo}`);
    else if (documentos.length >= MAX_DOCUMENTOS) semLugar.push(file);
    else documentos.push({ id, file, nome: nomeDoDocumentoPeloFicheiro(file.name), ajustes: {} });
  }
  if (semLugar.length === 1) {
    recusas.push(`${semLugar[0].name}: ficou de fora, porque são no máximo ${MAX_DOCUMENTOS} documentos por vez.`);
  } else if (semLugar.length > 1) {
    recusas.push(
      `${semLugar.length} documentos, a partir de ${semLugar[0].name}, ficaram de fora: são no máximo ${MAX_DOCUMENTOS} por vez.`,
    );
  }
  return { documentos, recusas };
}
