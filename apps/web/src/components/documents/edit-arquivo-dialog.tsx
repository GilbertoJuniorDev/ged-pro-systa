'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ArquivoDto } from '@/types';
import { useUpdateArquivo } from '@/hooks/use-arquivos';
import { Dialog } from '@/components/ui/dialog';
import { ArquivoFields } from './arquivo-fields';
import { arquivoPayload, arquivoSchema, type ArquivoFormData } from './arquivo-form';
import { DepartamentoField } from './departamento-field';

interface Props {
  readonly arquivo: ArquivoDto;
  readonly onClose: () => void;
}

export function EditArquivoDialog({ arquivo, onClose }: Props) {
  const update = useUpdateArquivo();
  const responsavelSalvo = arquivo.responsavel?.id ?? '';
  const form = useForm<ArquivoFormData>({
    resolver: zodResolver(arquivoSchema),
    defaultValues: {
      nome: arquivo.nome,
      descricao: arquivo.descricao ?? '',
      responsavelId: responsavelSalvo,
      dataAbertura: arquivo.dataAbertura,
      departamentoIds: [...arquivo.departamentoIds],
      nivelAcesso: arquivo.nivelAcesso,
      suporte: arquivo.suporte,
      enderecamentoId: arquivo.enderecamentoId ?? '',
    },
  });

  function onSubmit(data: ArquivoFormData) {
    update.mutate(
      {
        id: arquivo.id,
        // Sem departamento: editar nunca muda o dono do Arquivo.
        payload: {
          ...arquivoPayload(data, arquivo),
          // Só envia quando muda: o responsável atual pode ser de um departamento que quem
          // edita não alcança (a API recusaria).
          ...(data.responsavelId !== responsavelSalvo ? { responsavelId: data.responsavelId || null } : {}),
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title={`Editar Arquivo ${arquivo.codigo}`}
      onClose={onClose}
      onSubmit={form.handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={update.isPending}
      isDirty={form.formState.isDirty}
    >
      <DepartamentoField label="Departamento (dono)" nome={arquivo.departamentoNome} />
      <ArquivoFields
        form={form}
        departamentoId={arquivo.departamentoId}
        responsavelAtual={arquivo.responsavel}
        salvo={arquivo}
      />
    </Dialog>
  );
}
