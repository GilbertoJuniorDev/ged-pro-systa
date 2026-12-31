'use client';

import { useRef, useState } from 'react';
import type { DocumentoProtocoladoDto } from '@/types';
import { useUploadDocument } from '@/hooks/use-documents';
import { ApiError } from '@/lib/api-client';
import { adicionaisParaEnviar } from '@/lib/departamentos-adicionais';
import { EnvioIds } from '@/lib/envio-id';
import { fundamentoParaEnviar } from './fundamento';
import { somenteDigitos } from './interessado-fields';
import type { UploadDocumentFormData } from './upload-document-schema';

/** O envio de um protocolo: um de cada vez, e o repetido depois de uma falha é o mesmo envio. */
export function useEnvioDoProtocolo(onRegistrado: (documento: DocumentoProtocoladoDto) => void) {
  const upload = useUploadDocument();
  const [falha, setFalha] = useState<unknown>(null);
  const [envioIds] = useState(() => new EnvioIds());
  const enviando = useRef(false);

  function enviar(file: File, data: UploadDocumentFormData, departamentoId: string): void {
    // O segundo clique chega antes de o botão ser desabilitado.
    if (enviando.current) return;
    enviando.current = true;
    setFalha(null);
    upload.mutate(
      {
        file,
        envioId: envioIds.de(file),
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
      },
      {
        onSuccess: onRegistrado,
        onError: (error) => {
          // Recusado de vez por este id (ex.: já registrado e excluído): o próximo é outro envio.
          if (error instanceof ApiError && error.statusCode === 409) envioIds.esquecer(file);
          setFalha(error);
        },
        onSettled: () => {
          enviando.current = false;
        },
      },
    );
  }

  return { enviar, isPending: upload.isPending, progresso: upload.progresso, falha };
}
