'use client';

import { useId } from 'react';
import { Controller } from 'react-hook-form';
import type { ClasseDto } from '@/types';
import { useDepartmentName } from '@/hooks/use-active-department';
import { useAuth } from '@/hooks/use-auth';
import { useDepartments } from '@/hooks/use-departments';
import { isFullAccessRole } from '@/hooks/use-permissions';
import { rotuloClasse } from '@/lib/classes';
import { Combobox } from '@/components/ui/combobox';
import { MultiCombobox } from '@/components/ui/multi-combobox';
import { comDescendentes, montarArvore } from './arvore-classes';
import { usePlanoVocabulario } from './plano-vocabulario';
import type { ClasseForm } from './use-classe-form';
import * as s from './form-styles';

const FORA_DO_ACESSO = 'Fora do seu acesso';

interface Props {
  readonly form: ClasseForm;
  readonly classes: readonly ClasseDto[];
  /** Ausente = criação. */
  readonly classe?: ClasseDto;
}

/** Campos da Classe, na janela de criação e no painel de edição. */
export function ClasseCampos({ form, classes, classe }: Props) {
  const id = useId();
  const t = usePlanoVocabulario();
  const { register, control, formState: { errors } } = form;

  const arvore = montarArvore(classes);
  const proibidas = classe ? comDescendentes(arvore, classe.id) : new Set<string>();
  const maeAtual = classe?.classeMaeId;
  const maeOptions = [
    { value: '', label: t.semMae },
    // Sem isto, a Classe pareceria estar na raiz.
    ...(maeAtual && !classes.some((c) => c.id === maeAtual) ? [{ value: maeAtual, label: FORA_DO_ACESSO }] : []),
    ...arvore
      .filter((no) => !proibidas.has(no.classe.id))
      .map((no) => ({ value: no.classe.id, label: rotuloClasse(no.classe) })),
  ];

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className={s.LABEL_CLASS} htmlFor={`${id}-codigo`}>Código *</label>
          <input id={`${id}-codigo`} {...register('codigo')} placeholder="ex: 010.1" className={s.INPUT_CLASS} />
          {errors.codigo && <p role="alert" className={s.ERROR_CLASS}>{errors.codigo.message}</p>}
        </div>
        <div className="sm:col-span-2">
          <label className={s.LABEL_CLASS} htmlFor={`${id}-nome`}>Nome *</label>
          <input id={`${id}-nome`} {...register('nome')} className={s.INPUT_CLASS} />
          {errors.nome && <p role="alert" className={s.ERROR_CLASS}>{errors.nome.message}</p>}
        </div>
      </div>
      <div>
        <label className={s.LABEL_CLASS} htmlFor={`${id}-descricao`}>Descrição</label>
        <textarea id={`${id}-descricao`} rows={3} {...register('descricao')} className={`${s.INPUT_CLASS} resize-none`} />
        {errors.descricao && <p role="alert" className={s.ERROR_CLASS}>{errors.descricao.message}</p>}
      </div>
      <div>
        <label className={s.LABEL_CLASS} htmlFor={`${id}-mae`}>{t.mae}</label>
        <Controller name="classeMaeId" control={control} render={({ field }) => (
          <Combobox id={`${id}-mae`} value={field.value} onValueChange={field.onChange} options={maeOptions} />
        )} />
      </div>
      <div>
        <span className={s.LABEL_CLASS}>Restrita aos departamentos</span>
        <Controller name="departamentoIds" control={control} render={({ field }) => (
          <DepartamentosDaClasse values={field.value} iniciais={classe?.departamentoIds ?? []} onChange={field.onChange} />
        )} />
        <p className="mt-1 text-xs text-muted-foreground">{t.valeParaTodos}</p>
      </div>
    </>
  );
}

/** Só o administrador lê a lista de departamentos; os outros veem os que a Classe já tem. */
function DepartamentosDaClasse({ values, iniciais, onChange }: {
  readonly values: readonly string[];
  readonly iniciais: readonly string[];
  readonly onChange: (values: string[]) => void;
}) {
  const { user } = useAuth();
  const { data } = useDepartments(isFullAccessRole(user?.role));
  const nomeDe = useNomeDoDepartamento();
  const options = data
    ? data.map((d) => ({ value: d.id, label: d.nome }))
    : iniciais.map((id) => ({ value: id, label: nomeDe(id) }));
  return <MultiCombobox values={values} onValuesChange={onChange} options={options} placeholder="Todos os departamentos" />;
}

/** Nome do departamento, ou o motivo de ele não aparecer. */
export function useNomeDoDepartamento(): (id: string) => string {
  const nomeDe = useDepartmentName();
  return (id) => {
    const nome = nomeDe(id);
    return nome === '—' ? FORA_DO_ACESSO : nome;
  };
}
