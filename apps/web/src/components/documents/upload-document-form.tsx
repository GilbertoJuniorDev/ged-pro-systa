'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { NIVEL_ACESSO } from '@/types';
import { useUploadDocument } from '@/hooks/use-documents';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { useClasses } from '@/hooks/use-classes';
import { classesSelecionaveis, rotuloClasse } from '@/lib/classes';
import { useDossieOptions } from '@/hooks/use-dossies';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfidentialitySection } from '@/components/documents/confidentiality-section';
import { ProtocoloFields } from '@/components/documents/protocolo-fields';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { baseSchema, gedSchema } from '@/components/documents/upload-document-schema';
import type { UploadDocumentFormData } from '@/components/documents/upload-document-schema';
import { DepartamentoField } from '@/components/documents/departamento-field';
import { DocumentoDropzone } from '@/components/documents/documento-dropzone';
import { somenteDigitos } from '@/components/documents/interessado-fields';

export function UploadDocumentForm() {
  const router = useRouter();
  const upload = useUploadDocument();
  const { departmentId } = useActiveDepartment();
  const { hasPermission } = usePermissions();
  const canManageConfidentiality = hasPermission('DOCUMENTS_MANAGE_CONFIDENTIALITY');
  const { isGed } = useModoUso();

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isDirty },
  } = useForm<UploadDocumentFormData>({
    resolver: zodResolver(isGed ? gedSchema : baseSchema),
    defaultValues: {
      nome: '',
      descricao: '',
      confidentiality: {
        nivelAcesso: NIVEL_ACESSO.RESTRITO,
        accessDepartamentoIds: [],
        accessUserIds: [],
        exigeCadastro: false,
        destaque: false,
      },
      protocolo: { dataDocumento: hojeNoFusoDaInstancia(), interessadoNome: '', interessadoDocumento: '' },
    },
  });

  // Trocar de departamento descarta o que foi preenchido aqui: a Tarja avisa antes.
  useUnsavedChanges(isDirty || file !== null);

  const { data: classes } = useClasses();
  const { data: dossies } = useDossieOptions(departmentId);
  // Documento em Dossiê não tem Classe própria: usa a do Dossiê.
  const emDossie = !!watch('dossieId');

  const classeOptions = classesSelecionaveis(classes ?? [], departmentId).map(
    (c) => ({ value: c.id, label: rotuloClasse(c) }),
  );
  const dossieOptions = [
    { value: '', label: 'Nenhum (avulso)' },
    ...(dossies ?? []).map((d) => ({ value: d.id, label: d.nome })),
  ];

  // Com outros campos inválidos o onSubmit não roda: avisa da falta do documento também.
  function onInvalid() {
    if (!file) setFileError('Selecione um documento para protocolar');
  }

  function onSubmit(data: UploadDocumentFormData) {
    if (!file) {
      setFileError('Selecione um documento para protocolar');
      return;
    }
    upload.mutate(
      {
        file,
        nome: data.nome === '' ? undefined : data.nome,
        descricao: data.descricao === '' ? undefined : data.descricao,
        validade: data.validade === '' ? undefined : data.validade,
        nivelAcesso: data.confidentiality.nivelAcesso,
        departamentoId: departmentId,
        classeId: data.classeId === '' || data.dossieId ? undefined : data.classeId,
        dossieId: data.dossieId === '' ? undefined : data.dossieId,
        destaque: data.confidentiality.destaque,
        exigeCadastro: data.confidentiality.exigeCadastro,
        accessDepartamentoIds: data.confidentiality.accessDepartamentoIds,
        accessUserIds: data.confidentiality.accessUserIds,
        dataDocumento: data.protocolo.dataDocumento,
        origem: data.protocolo.origem,
        tipoDocumentalId: data.protocolo.tipoDocumentalId,
        interessadoNome: data.protocolo.interessadoNome.trim() || undefined,
        interessadoDocumento: somenteDigitos(data.protocolo.interessadoDocumento) || undefined,
      },
      { onSuccess: () => router.push('/documents') },
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-5">
      <DocumentoDropzone
        file={file}
        fileError={fileError}
        onFileChange={setFile}
        onFileError={setFileError}
      />

      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="nome">
          Nome
        </label>
        <input
          id="nome"
          {...register('nome')}
          placeholder="ex: Contrato de Prestação de Serviços"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
      </div>

      <div>
        <label className="block text-sm text-muted-foreground mb-1" htmlFor="descricao">
          Descrição
        </label>
        <textarea
          id="descricao"
          {...register('descricao')}
          rows={2}
          placeholder="Descreva o conteúdo do documento..."
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
        {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
      </div>

      <Controller
        name="protocolo"
        control={control}
        render={({ field }) => (
          <ProtocoloFields
            value={field.value}
            onChange={field.onChange}
            errors={{
              dataDocumento: errors.protocolo?.dataDocumento?.message,
              tipoDocumentalId: errors.protocolo?.tipoDocumentalId?.message,
              origem: errors.protocolo?.origem?.message,
              interessadoNome: errors.protocolo?.interessadoNome?.message,
              interessadoDocumento: errors.protocolo?.interessadoDocumento?.message,
            }}
          />
        )}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <DepartamentoField />
        <div>
          <label className="block text-sm text-muted-foreground mb-1">Validade</label>
          <Controller
            name="validade"
            control={control}
            render={({ field }) => (
              <DatePicker value={field.value} onChange={field.onChange} placeholder="Data de validade" />
            )}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm text-muted-foreground mb-1">Classe</label>
          <Controller
            name="classeId"
            control={control}
            render={({ field }) => (
              <Combobox
                value={emDossie ? '' : field.value}
                onValueChange={field.onChange}
                options={classeOptions}
                placeholder="Selecione a Classe"
                disabled={emDossie}
                error={!!errors.classeId}
              />
            )}
          />
          {errors.classeId ? (
            <p className="text-danger text-xs mt-1">{errors.classeId.message}</p>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              {emDossie
                ? 'O documento usa a Classe do Dossiê.'
                : isGed
                  ? 'Obrigatória para documento avulso.'
                  : 'Opcional — você pode classificar o documento depois.'}
            </p>
          )}
        </div>
        <div>
          <label className="block text-sm text-muted-foreground mb-1">Dossiê</label>
          <Controller
            name="dossieId"
            control={control}
            render={({ field }) => (
              <Combobox
                value={field.value ?? ''}
                onValueChange={field.onChange}
                options={dossieOptions}
                placeholder="Nenhum (avulso)"
              />
            )}
          />
        </div>
      </div>

      <div>
        <Controller
          name="confidentiality"
          control={control}
          render={({ field }) => (
            <ConfidentialitySection
              value={field.value}
              onChange={field.onChange}
              canManage={canManageConfidentiality}
              errors={{
                nivelAcesso: errors.confidentiality?.nivelAcesso?.message,
                accessUserIds: errors.confidentiality?.accessUserIds?.message,
              }}
            />
          )}
        />
      </div>

      <div className="flex justify-end gap-3 border-t border-border pt-5">
        <button
          type="button"
          onClick={() => router.push('/documents')}
          disabled={upload.isPending}
          className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={upload.isPending}
          className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-pill transition-colors disabled:opacity-50"
        >
          {upload.isPending ? 'Protocolando…' : 'Protocolar Documento'}
        </button>
      </div>
    </form>
  );
}
