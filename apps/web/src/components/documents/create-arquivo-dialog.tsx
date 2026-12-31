'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { SUPORTE_ARQUIVO } from '@/types';
import { useCreateArquivo } from '@/hooks/use-arquivos';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useAuth } from '@/hooks/use-auth';
import { usePermissions } from '@/hooks/use-permissions';
import { Dialog } from '@/components/ui/dialog';
import { ArquivoFields } from './arquivo-fields';
import { arquivoPayload, arquivoSchema, type ArquivoFormData } from './arquivo-form';
import { CodigoPrevisto } from './codigo-previsto';
import { DepartamentoField } from './departamento-field';

interface Props {
  readonly onClose: () => void;
}

export function CreateArquivoDialog({ onClose }: Props) {
  const create = useCreateArquivo();
  const { user } = useAuth();
  const { departmentId } = useActiveDepartment();
  const podeMudarNivel = usePermissions().temNoDepartamento('GERENCIAR_NIVEL_ACESSO');
  const form = useForm<ArquivoFormData>({
    resolver: zodResolver(arquivoSchema),
    // Por padrão quem cadastra responde pelo Arquivo, aberto hoje.
    defaultValues: {
      nome: '',
      descricao: '',
      responsavelId: user?.id ?? '',
      dataAbertura: hojeNoFusoDaInstancia(),
      departamentosAdicionais: [],
      nivelAcesso: undefined,
      suporte: SUPORTE_ARQUIVO.FISICO,
      enderecamentoId: '',
    },
  });

  function onSubmit(data: ArquivoFormData) {
    if (!departmentId) return;
    create.mutate(
      { ...arquivoPayload(data), responsavelId: data.responsavelId || null, departamentoId: departmentId },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Novo Arquivo"
      onClose={onClose}
      onSubmit={form.handleSubmit(onSubmit)}
      submitLabel="Criar Arquivo"
      pendingLabel="Criando…"
      isPending={create.isPending}
      isDirty={form.formState.isDirty}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <DepartamentoField label="Departamento (dono)" />
        <CodigoPrevisto />
      </div>
      <ArquivoFields
        form={form}
        departamentoId={departmentId}
        pode={{ dados: true, departamentos: true, nivelAcesso: podeMudarNivel }}
      />
    </Dialog>
  );
}
