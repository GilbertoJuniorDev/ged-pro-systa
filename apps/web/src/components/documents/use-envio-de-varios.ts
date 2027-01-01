'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { DocumentoProtocoladoDto } from '@/types';
import { useUploadDocument } from '@/hooks/use-documents';
import { ApiError } from '@/lib/api-client';
import type { EnvioIds } from '@/lib/envio-id';
import type { PedidoDeVarios } from './pedido-do-protocolo';

type Resultado =
  | { readonly situacao: 'aguardando' | 'enviando' }
  | { readonly situacao: 'registrado'; readonly documento: DocumentoProtocoladoDto }
  | { readonly situacao: 'falhou'; readonly falha: unknown };

export type Envio = { readonly pedido: PedidoDeVarios } & Resultado;
export type EnvioRegistrado = Extract<Envio, { situacao: 'registrado' }>;

export const foiRegistrado = (envio: Envio): envio is EnvioRegistrado => envio.situacao === 'registrado';

/** Vários documentos, um de cada vez, cada um com o próprio `envioId`. A falha de um não para os outros. */
export function useEnvioDeVarios(envioIds: EnvioIds) {
  const upload = useUploadDocument({ avisar: false });
  const [envios, setEnvios] = useState<readonly Envio[]>([]);
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);
  const naTela = useRef(true);
  useEffect(() => {
    naTela.current = true;
    return () => {
      naTela.current = false;
    };
  }, []);

  async function registrar({ id: _id, ...pedido }: PedidoDeVarios): Promise<Resultado> {
    try {
      const documento = await upload.mutateAsync({ ...pedido, envioId: envioIds.de(pedido.file) });
      return { situacao: 'registrado', documento };
    } catch (falha) {
      // Recusado de vez por este id (ex.: já registrado e excluído): o próximo é outro envio.
      if (falha instanceof ApiError && falha.statusCode === 409) envioIds.esquecer(pedido.file);
      return { situacao: 'falhou', falha };
    }
  }

  async function percorrer(lista: readonly Envio[]): Promise<void> {
    // O segundo clique chega antes de o botão sair da tela.
    if (ocupado.current) return;
    ocupado.current = true;
    setAberto(true);
    setEnviando(true);
    const atual = [...lista];
    const pendentes = lista.filter(({ situacao }) => situacao === 'aguardando').length;
    let registrados = 0;
    for (const [i, { pedido, situacao }] of lista.entries()) {
      if (situacao !== 'aguardando') continue;
      // Quem saiu confirmou que os que faltam não vão.
      if (!naTela.current) break;
      atual[i] = { pedido, situacao: 'enviando' };
      setEnvios([...atual]);
      const resultado = await registrar(pedido);
      if (resultado.situacao === 'registrado') registrados += 1;
      atual[i] = { pedido, ...resultado };
      setEnvios([...atual]);
    }
    // Também para quem saiu da tela, e não verá o resultado.
    if (registrados > 0) toast.success(`Documentos protocolados: ${registrados} de ${pendentes}`);
    ocupado.current = false;
    setEnviando(false);
  }

  return {
    envios,
    /** O resultado está na tela, no lugar do formulário. */
    aberto,
    enviando,
    progresso: upload.progresso,
    enviar: (pedidos: readonly PedidoDeVarios[]) =>
      void percorrer([
        ...envios.filter(foiRegistrado),
        ...pedidos.map((pedido): Envio => ({ pedido, situacao: 'aguardando' })),
      ]),
    tentarDeNovo: () =>
      void percorrer(
        envios.map((envio): Envio => (foiRegistrado(envio) ? envio : { pedido: envio.pedido, situacao: 'aguardando' })),
      ),
    /** Volta ao formulário. Os registrados continuam contados. */
    fechar: () => {
      setEnvios(envios.filter(foiRegistrado));
      setAberto(false);
    },
  };
}
