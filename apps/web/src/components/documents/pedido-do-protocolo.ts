import type { UploadDocumentPayload } from '@/hooks/use-documents';
import { adicionaisParaEnviar } from '@/lib/departamentos-adicionais';
import type { DocumentoEscolhido } from './documentos-escolhidos';
import { fundamentoParaEnviar } from './fundamento';
import { somenteDigitos } from './interessado-fields';
import type { UploadDocumentFormData } from './upload-document-schema';

export type PedidoDoProtocolo = Omit<UploadDocumentPayload, 'envioId'> & { readonly nome: string };

/** Entre vários: o `id` é o do documento escolhido. */
export type PedidoDeVarios = PedidoDoProtocolo & { readonly id: string };

/** O que a API recebe de um documento, a partir do formulário. */
export function pedidoDoProtocolo(file: File, data: UploadDocumentFormData, departamentoId: string): PedidoDoProtocolo {
  return {
    file,
    nome: data.nome,
    descricao: data.descricao || undefined,
    validade: data.validade || undefined,
    nivelAcesso: data.confidentiality.nivelAcesso,
    ...fundamentoParaEnviar(data.confidentiality),
    departamentoId,
    classeId: data.avulso && data.classeId ? data.classeId : undefined,
    dossieId: data.avulso ? undefined : data.dossieId,
    destaque: data.confidentiality.destaque,
    exigeCadastro: data.confidentiality.exigeCadastro,
    departamentosAdicionais: adicionaisParaEnviar(data.confidentiality.departamentosAdicionais),
    accessUserIds: data.confidentiality.accessUserIds,
    dataDocumento: data.protocolo.dataDocumento,
    origem: data.protocolo.origem,
    tipoDocumentalId: data.protocolo.tipoDocumentalId,
    interessadoNome: data.protocolo.interessadoNome.trim() || undefined,
    interessadoDocumento: somenteDigitos(data.protocolo.interessadoDocumento) || undefined,
  };
}

/** Os campos de todos, com o nome e os ajustes deste documento. */
function dadosDoDocumento(
  data: UploadDocumentFormData,
  { nome, ajustes: { validade, ...doProtocolo } }: DocumentoEscolhido,
): UploadDocumentFormData {
  return {
    ...data,
    nome: nome.trim(),
    validade: validade ?? data.validade,
    protocolo: { ...data.protocolo, ...doProtocolo },
  };
}

/** Um pedido por documento. Sozinho, ele usa o nome do formulário. */
export function pedidosDeVarios(
  documentos: readonly DocumentoEscolhido[],
  data: UploadDocumentFormData,
  departamentoId: string,
): readonly PedidoDeVarios[] {
  return documentos.map((documento) => ({
    id: documento.id,
    ...pedidoDoProtocolo(
      documento.file,
      documentos.length > 1 ? dadosDoDocumento(data, documento) : data,
      departamentoId,
    ),
  }));
}
