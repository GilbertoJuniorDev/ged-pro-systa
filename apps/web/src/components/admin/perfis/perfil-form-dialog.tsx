'use client';

import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ESCOPO, type CodigoPermissao, type Escopo, type PerfilDto } from '@ged/types';
import { Dialog } from '@/components/ui/dialog';
import { ERROR_CLASS, INPUT_CLASS, LABEL_CLASS } from '@/components/ui/form-styles';
import { FormSection } from '@/components/ui/form-section';
import { InfoNote } from '@/components/ui/info-note';
import { useAlterarPerfil, useCriarPerfil } from '@/hooks/use-perfis';
import { perfilSchema, quantasTem, type PerfilFormData } from './editar-perfis';
import { PermissoesField } from './permissoes-field';

interface Props {
  readonly escopo: Escopo;
  /** Ausente, cria um. */
  readonly perfil?: PerfilDto;
  readonly permissoesQueFaltam: readonly CodigoPermissao[];
  readonly onClose: () => void;
}

function valoresDe(escopo: Escopo, perfil: PerfilDto | undefined): PerfilFormData {
  return {
    nome: perfil?.nome ?? '',
    descricao: perfil?.descricao ?? '',
    permissoes: [...(perfil?.permissoes ?? (escopo === ESCOPO.DEPARTAMENTO ? (['VISUALIZAR'] as const) : []))],
  };
}

export function PerfilFormDialog({ escopo, perfil, permissoesQueFaltam, onClose }: Props) {
  const criar = useCriarPerfil();
  const alterar = useAlterarPerfil();
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<PerfilFormData>({ resolver: zodResolver(perfilSchema), defaultValues: valoresDe(escopo, perfil) });

  function salvar({ nome, descricao: texto, permissoes }: PerfilFormData): void {
    const descricao = texto === '' ? null : texto;
    if (!perfil) {
      criar.mutate({ nome, descricao, escopo, permissoes }, { onSuccess: onClose });
      return;
    }
    // Só o que mudou: renomear não pode desfazer o que outra pessoa acabou de marcar.
    const mesmas = permissoes.join() === perfil.permissoes.join();
    const mudancas = {
      ...(nome !== perfil.nome && { nome }),
      ...(descricao !== perfil.descricao && { descricao }),
      ...(!mesmas && { permissoes }),
    };
    alterar.mutate({ id: perfil.id, mudancas }, { onSuccess: onClose });
  }

  const tipo = escopo === ESCOPO.EMPRESA ? 'da empresa' : 'do departamento';
  return (
    <Dialog
      title={perfil ? `Editar perfil ${tipo}` : `Novo perfil ${tipo}`}
      onClose={onClose}
      onSubmit={handleSubmit(salvar)}
      submitLabel={perfil ? 'Salvar' : 'Criar perfil'}
      pendingLabel={perfil ? 'Salvando…' : 'Criando…'}
      isPending={criar.isPending || alterar.isPending}
      isDirty={isDirty}
    >
      {perfil && perfil.pessoas > 0 && (
        <InfoNote>
          <p>
            {quantasTem(perfil.pessoas).frase}: o que você mudar vale para {quantasTem(perfil.pessoas).elas} assim
            que salvar.
          </p>
        </InfoNote>
      )}
      <div>
        <label className={LABEL_CLASS} htmlFor="perfil-nome">
          Nome <span className="text-danger">*</span>
        </label>
        <input
          id="perfil-nome"
          {...register('nome')}
          className={INPUT_CLASS}
          aria-invalid={errors.nome !== undefined}
          aria-describedby={errors.nome && 'perfil-nome-erro'}
        />
        {errors.nome && (
          <p id="perfil-nome-erro" className={ERROR_CLASS}>
            {errors.nome.message}
          </p>
        )}
      </div>
      <div>
        <label className={LABEL_CLASS} htmlFor="perfil-descricao">
          Descrição
        </label>
        <textarea
          id="perfil-descricao"
          rows={2}
          {...register('descricao')}
          className={`${INPUT_CLASS} resize-none`}
          aria-invalid={errors.descricao !== undefined}
          aria-describedby={errors.descricao && 'perfil-descricao-erro'}
        />
        {errors.descricao && (
          <p id="perfil-descricao-erro" className={ERROR_CLASS}>
            {errors.descricao.message}
          </p>
        )}
      </div>
      <FormSection title="O que este perfil permite">
        <Controller
          control={control}
          name="permissoes"
          render={({ field: { value, onChange } }) => (
            <PermissoesField escopo={escopo} value={value} onChange={onChange} queFaltam={permissoesQueFaltam} />
          )}
        />
      </FormSection>
    </Dialog>
  );
}
