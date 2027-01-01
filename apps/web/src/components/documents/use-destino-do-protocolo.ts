'use client';

import { useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useAuth } from '@/hooks/use-auth';
import type { UploadDocumentFormData } from './upload-document-schema';

/**
 * O departamento em que o formulário foi aberto. Trocado em outra aba, a tela fica com o que foi
 * digitado (ver `useDepartmentSwitch`), e o envio espera a pessoa dizer para onde vai.
 */
export function useDestinoDoProtocolo({ getValues, setValue }: UseFormReturn<UploadDocumentFormData>) {
  const { user } = useAuth();
  const { department: ativo } = useActiveDepartment();
  const [destino, setDestino] = useState(ativo);

  function usarAtivo(): void {
    setDestino(ativo);
    // Eram do outro departamento.
    for (const campo of ['arquivoId', 'dossieId', 'classeId'] as const) setValue(campo, '', { shouldDirty: true });
    // No outro, o perfil talvez não abra os Sigilosos: a API tira a liberação se não for preciso.
    const acesso = getValues('confidentiality');
    if (acesso.nivelAcesso === 'SIGILOSO' && user?.id) {
      setValue('confidentiality', { ...acesso, accessUserIds: [...new Set([user.id, ...acesso.accessUserIds])] });
    }
  }

  return { ativo, destino, trocado: !!ativo && ativo.id !== destino?.id, usarAtivo };
}
