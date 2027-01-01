'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation } from '@tanstack/react-query';
import { downloadFile } from '../lib/download';
import { mensagemDaFalhaNoDownload } from '../lib/falha-no-download';

/** Baixa um PDF gerado pela API: guia, termo, Listagem ou Edital. */
export function useBaixarPdf() {
  const { data: session } = useSession();
  return useMutation({
    mutationFn: ({ path, filename }: { readonly path: string; readonly filename: string }) =>
      downloadFile(path, session?.user?.accessToken, filename),
    onError: (err) => toast.error(mensagemDaFalhaNoDownload(err)),
  });
}
