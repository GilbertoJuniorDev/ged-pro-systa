'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ARQUIVO_STATUS, DOSSIE_STATUS, type DossieDto } from '@/types';
import { useUpdateDossie } from '@/hooks/use-dossies';
import { useDepartmentName } from '@/hooks/use-active-department';
import { Dialog } from '@/components/ui/dialog';
import { DepartamentoField } from './departamento-field';
import { DossieFields, type PodeNoDossie } from './dossie-fields';
import { dossieSchema, type DossieFormData } from './dossie-form';
import { interessadoDoDto, somenteDigitos } from './interessado-fields';

interface Props {
  readonly dossie: DossieDto;
  readonly onClose: () => void;
}

function nomeDoArquivo({ arquivo, arquivoId }: DossieDto): string {
  if (arquivo) return `${arquivo.codigo} — ${arquivo.nome}`;
  return arquivoId ? 'Arquivo atual' : 'Nenhum (dossiê avulso)';
}

/** Por que a API não muda a Classe nem o Arquivo deste Dossiê. */
function motivoDoEncerramento({ status, arquivo }: DossieDto): string | undefined {
  if (status === DOSSIE_STATUS.ENCERRADO) return 'Dossiê encerrado: reabra o Dossiê para mudar.';
  if (arquivo?.status === ARQUIVO_STATUS.ENCERRADO) return 'Arquivo encerrado: reabra o Arquivo para mudar.';
  return undefined;
}

export function EditDossieDialog({ dossie, onClose }: Props) {
  const update = useUpdateDossie();
  const nomeDepartamento = useDepartmentName();
  const form = useForm<DossieFormData>({
    resolver: zodResolver(dossieSchema),
    defaultValues: {
      nome: dossie.nome,
      descricao: dossie.descricao ?? '',
      arquivoId: dossie.arquivoId ?? '',
      classeId: dossie.classeId ?? '',
      nivelAcesso: dossie.nivelAcesso,
      interessado: interessadoDoDto(dossie),
    },
  });

  const motivo = motivoDoEncerramento(dossie);
  const pode: PodeNoDossie = {
    dados: dossie.acoes.includes('GERENCIAR_DOSSIES'),
    classe: !motivo && dossie.acoes.includes('CLASSIFICAR'),
    nivelAcesso: dossie.acoes.includes('GERENCIAR_NIVEL_ACESSO'),
  };

  function onSubmit(data: DossieFormData) {
    // Um pedido sem mudança é de quem gerencia os Dossiês.
    if (!pode.dados && !form.formState.isDirty) return onClose();
    update.mutate(
      {
        id: dossie.id,
        // Só o que a pessoa pode mudar. Sem departamento: editar nunca muda o do Dossiê.
        payload: {
          ...(pode.dados && {
            nome: data.nome,
            descricao: data.descricao || null,
            arquivoId: data.arquivoId || null,
            // Vazio limpa o Interessado.
            interessadoNome: data.interessado.interessadoNome.trim() || null,
            interessadoDocumento: somenteDigitos(data.interessado.interessadoDocumento) || null,
          }),
          // Só reenvia a Classe quando muda: reclassificar refixa a Temporalidade.
          classeId:
            pode.classe && data.classeId && data.classeId !== dossie.classeId ? data.classeId : undefined,
          nivelAcesso: pode.nivelAcesso ? data.nivelAcesso : undefined,
        },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog
      title="Editar Dossiê"
      onClose={onClose}
      onSubmit={form.handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={update.isPending}
      isDirty={form.formState.isDirty}
    >
      <DepartamentoField nome={nomeDepartamento(dossie.departamentoId) ?? '—'} />
      <DossieFields
        form={form}
        departamentoId={dossie.departamentoId}
        pode={pode}
        encerrado={motivo ? { arquivo: nomeDoArquivo(dossie), motivo } : undefined}
        isEdicao
      />
    </Dialog>
  );
}
