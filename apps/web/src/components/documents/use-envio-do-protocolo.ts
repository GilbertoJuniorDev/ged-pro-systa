'use client';

import { useRef, useState } from 'react';
import type { DocumentoProtocoladoDto } from '@/types';
import { useUploadDocument } from '@/hooks/use-documents';
import { ApiError } from '@/lib/api-client';
import type { EnvioIds } from '@/lib/envio-id';
import type { PedidoDoProtocolo } from './pedido-do-protocolo';

/** O envio de um protocolo: um de cada vez, e o repetido depois de uma falha é o mesmo envio. */
export function useEnvioDoProtocolo(envioIds: EnvioIds, onRegistrado: (documento: DocumentoProtocoladoDto) => void) {
  const upload = useUploadDocument();
  const [falha, setFalha] = useState<unknown>(null);
  const enviando = useRef(false);

  function enviar(pedido: PedidoDoProtocolo): void {
    // O segundo clique chega antes de o botão ser desabilitado.
    if (enviando.current) return;
    enviando.current = true;
    setFalha(null);
    upload.mutate(
      { ...pedido, envioId: envioIds.de(pedido.file) },
      {
        onSuccess: onRegistrado,
        onError: (error) => {
          // Recusado de vez por este id (ex.: já registrado e excluído): o próximo é outro envio.
          if (error instanceof ApiError && error.statusCode === 409) envioIds.esquecer(pedido.file);
          setFalha(error);
        },
        onSettled: () => {
          enviando.current = false;
        },
      },
    );
  }

  return { enviar, isPending: upload.isPending, progresso: upload.progresso, falha, esquecerFalha: () => setFalha(null) };
}
