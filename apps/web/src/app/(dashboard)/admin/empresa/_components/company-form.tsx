'use client';

import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { useUpsertCompany } from '@/hooks/use-company';
import type { CompanyDto } from '@/types';
import { useDirtyForm } from './dirty-forms';

interface FormState {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  nomeEmpresarial: string;
  inscricaoEstadual: string;
  matriz: boolean;
  dataAbertura: string;
  porte: string;
  naturezaJuridicaCodigo: string;
  naturezaJuridicaDescricao: string;
  situacaoCadastral: string;
  situacaoCadastralData: string;
}

const EMPTY: FormState = {
  cnpj: '',
  razaoSocial: '',
  nomeFantasia: '',
  nomeEmpresarial: '',
  inscricaoEstadual: '',
  matriz: true,
  dataAbertura: '',
  porte: '',
  naturezaJuridicaCodigo: '',
  naturezaJuridicaDescricao: '',
  situacaoCadastral: '',
  situacaoCadastralData: '',
};

const PORTE_OPTIONS = [
  { value: 'ME', label: 'ME' },
  { value: 'EPP', label: 'EPP' },
  { value: 'DEMAIS', label: 'Demais' },
] as const;

const SITUACAO_OPTIONS = [
  { value: 'ATIVA', label: 'Ativa' },
  { value: 'SUSPENSA', label: 'Suspensa' },
  { value: 'INAPTA', label: 'Inapta' },
  { value: 'BAIXADA', label: 'Baixada' },
  { value: 'NULA', label: 'Nula' },
] as const;

function toForm(company: CompanyDto): FormState {
  return {
    cnpj: company.cnpj,
    razaoSocial: company.razaoSocial,
    nomeFantasia: company.nomeFantasia ?? '',
    nomeEmpresarial: company.nomeEmpresarial ?? '',
    inscricaoEstadual: company.inscricaoEstadual ?? '',
    matriz: company.matriz,
    dataAbertura: company.dataAbertura ?? '',
    porte: company.porte ?? '',
    naturezaJuridicaCodigo: company.naturezaJuridicaCodigo ?? '',
    naturezaJuridicaDescricao: company.naturezaJuridicaDescricao ?? '',
    situacaoCadastral: company.situacaoCadastral ?? '',
    situacaoCadastralData: company.situacaoCadastralData ?? '',
  };
}

const FIELDS = Object.keys(EMPTY) as readonly (keyof FormState)[];

const onlyDigits = (value: string) => value.replace(/\D/g, '');

/** Dados cadastrais; `company` nulo é o primeiro cadastro. */
export function CompanyForm({ company }: { readonly company: CompanyDto | null }) {
  const upsert = useUpsertCompany();
  // Só o que foi digitado: o resto acompanha o que está salvo, mesmo se for recarregado.
  const [edits, setEdits] = useState<Partial<FormState>>({});
  const saved = company ? toForm(company) : EMPTY;
  const form: FormState = { ...saved, ...edits };
  useDirtyForm(FIELDS.some((field) => form[field] !== saved[field]));

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setEdits((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    upsert.mutate(
      {
        cnpj: onlyDigits(form.cnpj),
        razaoSocial: form.razaoSocial,
        nomeFantasia: form.nomeFantasia || null,
        nomeEmpresarial: form.nomeEmpresarial || null,
        inscricaoEstadual: form.inscricaoEstadual || null,
        matriz: form.matriz,
        dataAbertura: form.dataAbertura || null,
        porte: form.porte || null,
        naturezaJuridicaCodigo: form.naturezaJuridicaCodigo || null,
        naturezaJuridicaDescricao: form.naturezaJuridicaDescricao || null,
        situacaoCadastral: form.situacaoCadastral || null,
        situacaoCadastralData: form.situacaoCadastralData || null,
      },
      { onSuccess: () => setEdits({}) },
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Dados cadastrais"
      className="rounded-card border border-border bg-surface p-6 shadow-sm"
    >
      <fieldset disabled={upsert.isPending} className="min-w-0">
        <h2 className="mb-4 text-base font-semibold text-foreground">Dados cadastrais</h2>

        {!company && (
          <div className="mb-6 rounded-control border border-warning/30 px-4 py-3 text-sm text-warning">
            Nenhum registro encontrado. Preencha os dados abaixo para concluir o cadastro inicial.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="CNPJ *">
            <input required inputMode="numeric" maxLength={18} value={form.cnpj} onChange={(e) => update('cnpj', e.target.value)} className={inputCls} placeholder="00.000.000/0000-00" />
          </Field>
          <Field label="Razão Social *" className="md:col-span-2">
            <input required value={form.razaoSocial} onChange={(e) => update('razaoSocial', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Nome Fantasia">
            <input value={form.nomeFantasia} onChange={(e) => update('nomeFantasia', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Nome Empresarial" className="md:col-span-2">
            <input value={form.nomeEmpresarial} onChange={(e) => update('nomeEmpresarial', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Inscrição Estadual">
            <input value={form.inscricaoEstadual} onChange={(e) => update('inscricaoEstadual', e.target.value)} className={inputCls} />
          </Field>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Data de Abertura</span>
            <DatePicker value={form.dataAbertura || undefined} onChange={(v) => update('dataAbertura', v)} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Porte</span>
            <Combobox value={form.porte || undefined} onValueChange={(v) => update('porte', v)} options={PORTE_OPTIONS} placeholder="Selecionar porte" />
          </div>
          <Field label="Natureza Jurídica (código)">
            <input value={form.naturezaJuridicaCodigo} onChange={(e) => update('naturezaJuridicaCodigo', e.target.value)} placeholder="2062" className={inputCls} />
          </Field>
          <Field label="Natureza Jurídica (descrição)" className="md:col-span-2">
            <input value={form.naturezaJuridicaDescricao} onChange={(e) => update('naturezaJuridicaDescricao', e.target.value)} placeholder="Sociedade Empresária Limitada" className={inputCls} />
          </Field>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Situação Cadastral</span>
            <Combobox value={form.situacaoCadastral || undefined} onValueChange={(v) => update('situacaoCadastral', v)} options={SITUACAO_OPTIONS} placeholder="Selecionar situação" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Data da Situação</span>
            <DatePicker value={form.situacaoCadastralData || undefined} onChange={(v) => update('situacaoCadastralData', v)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground mt-7">
            <Checkbox checked={form.matriz} onChange={(e) => update('matriz', (e.target as HTMLInputElement).checked)} />
            É matriz
          </label>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            className="min-h-11 rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-60"
          >
            {upsert.isPending ? 'Salvando…' : company ? 'Salvar alterações' : 'Cadastrar empresa'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

const inputCls =
  'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-ring/30';

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
