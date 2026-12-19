'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { NIVEL_ENDERECAMENTO, type EnderecamentoDto } from '@/types';
import { useCreateEnderecamento, useUpdateEnderecamento } from '@/hooks/use-enderecamento';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
import {
  caminhoDoLocal,
  montarArvoreEnderecamento,
  NIVEL_ENDERECAMENTO_LABEL,
  niveisPermitidosSob,
} from '@/lib/enderecamento';
import * as s from '../plano-classificacao/form-styles';

const schema = z.object({
  nome: z.string().trim().min(1, 'Informe o nome do local').max(150, 'Máximo 150 caracteres'),
  nivel: z.nativeEnum(NIVEL_ENDERECAMENTO, { errorMap: () => ({ message: 'Selecione o nível' }) }),
  paiId: z.string(),
});

type FormData = z.infer<typeof schema>;

interface Props {
  readonly locais: readonly EnderecamentoDto[];
  // Edição: o local a renomear/mover. Criação: ausente.
  readonly local?: EnderecamentoDto;
  // Criação: local onde o novo local fica (null = raiz).
  readonly pai?: EnderecamentoDto | null;
  readonly onClose: () => void;
}

export function LocalFormDialog({ locais, local, pai = null, onClose }: Props) {
  const create = useCreateEnderecamento();
  const update = useUpdateEnderecamento();
  const pending = create.isPending || update.isPending;
  const niveis = niveisPermitidosSob(pai?.nivel ?? null);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      nome: local?.nome ?? '',
      nivel: local?.nivel ?? niveis[0],
      paiId: local?.paiId ?? '',
    },
  });

  // Na edição, o local pode ir para a raiz ou para baixo de qualquer local de nível mais externo.
  const paiOptions = local
    ? [
        { value: '', label: 'Nenhum (local raiz)' },
        ...montarArvoreEnderecamento(locais)
          .filter(({ local: candidato }) => niveisPermitidosSob(candidato.nivel).includes(local.nivel))
          .map(({ local: candidato }) => ({
            value: candidato.id,
            label: caminhoDoLocal(candidato.id, locais) ?? candidato.nome,
          })),
      ]
    : [];

  function onSubmit(data: FormData) {
    if (local) {
      update.mutate(
        { id: local.id, payload: { nome: data.nome, paiId: data.paiId === '' ? null : data.paiId } },
        { onSuccess: onClose },
      );
    } else {
      create.mutate(
        { nome: data.nome, nivel: data.nivel, ...(pai ? { paiId: pai.id } : {}) },
        { onSuccess: onClose },
      );
    }
  }

  const titulo = local ? 'Editar local' : pai ? `Novo local em ${pai.nome}` : 'Novo local';

  return (
    <Dialog
      title={titulo}
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={pending}
      isDirty={isDirty}
    >
      <div>
        <label className={s.LABEL_CLASS} htmlFor="local-nome">Nome *</label>
        <input id="local-nome" {...register('nome')} placeholder="ex: Sala 101" className={s.INPUT_CLASS} />
        {errors.nome && <p className={s.ERROR_CLASS}>{errors.nome.message}</p>}
      </div>
      {!local && (
        <div>
          <label className={s.LABEL_CLASS} htmlFor="local-nivel">Nível *</label>
          <Controller
            name="nivel"
            control={control}
            render={({ field }) => (
              <Combobox
                id="local-nivel"
                value={field.value}
                onValueChange={field.onChange}
                options={niveis.map((nivel) => ({ value: nivel, label: NIVEL_ENDERECAMENTO_LABEL[nivel] }))}
              />
            )}
          />
          {errors.nivel && <p className={s.ERROR_CLASS}>{errors.nivel.message}</p>}
        </div>
      )}
      {local && (
        <div>
          <label className={s.LABEL_CLASS} htmlFor="local-pai">Fica em</label>
          <Controller
            name="paiId"
            control={control}
            render={({ field }) => (
              <Combobox
                id="local-pai"
                value={field.value}
                onValueChange={field.onChange}
                options={paiOptions}
                placeholder="Nenhum (local raiz)"
              />
            )}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Os sublocais e os Arquivos guardados vão junto.
          </p>
        </div>
      )}
    </Dialog>
  );
}
