'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FileText, Upload, X } from 'lucide-react';
import { formatBytes } from '@/lib/utils';
import { NIVEL_ACESSO } from '@/types';
import { useUploadDocument } from '@/hooks/use-documents';
import { useDepartments } from '@/hooks/use-departments';
import { useClasses } from '@/hooks/use-classes';
import { classesSelecionaveis, rotuloClasse } from '@/lib/classes';
import { useDossieOptions } from '@/hooks/use-dossies';
import { useAuth } from '@/hooks/use-auth';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions, isFullAccessRole } from '@/hooks/use-permissions';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfidentialitySection } from '@/components/documents/confidentiality-section';
import { confidentialitySchema } from '@/components/documents/confidentiality-schema';
import { ProtocoloFields } from '@/components/documents/protocolo-fields';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { protocoloSchema } from '@/components/documents/protocolo-schema';
import { somenteDigitos } from '@/components/documents/interessado-fields';

const ALLOWED_EXTENSIONS = '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt';
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'text/plain',
];
const MAX_FILE_SIZE = 26_214_400; // 25MB — mesmo limite do backend

const baseSchema = z
  .object({
    nome: z
      .string()
      .max(200, 'Máximo 200 caracteres')
      .refine((v) => v === '' || v.length >= 2, 'Mínimo 2 caracteres')
      .optional()
      .or(z.literal('')),
    descricao: z.string().max(1000, 'Máximo 1000 caracteres').optional().or(z.literal('')),
    validade: z.string().optional().or(z.literal('')),
    departamentoId: z.string().optional().or(z.literal('')),
    classeId: z.string().optional().or(z.literal('')),
    dossieId: z.string().optional().or(z.literal('')),
    confidentiality: confidentialitySchema,
    protocolo: protocoloSchema,
  })
  .superRefine((val, ctx) => {
    if (val.classeId && !val.departamentoId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['departamentoId'],
        message: 'Selecione o departamento da Classe',
      });
    }
  });

// No GED o documento avulso precisa de Classe; em Dossiê vale a Classe do Dossiê.
const gedSchema = baseSchema.superRefine((val, ctx) => {
  if (!val.classeId && !val.dossieId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['classeId'],
      message: 'No modo GED, o documento avulso precisa de uma Classe',
    });
  }
});

type FormData = z.infer<typeof baseSchema>;

export function UploadDocumentForm() {
  const router = useRouter();
  const upload = useUploadDocument();
  const { user } = useAuth();
  const { hasPermission } = usePermissions();
  const canManageConfidentiality = hasPermission('DOCUMENTS_MANAGE_CONFIDENTIALITY');
  const isAdmin = isFullAccessRole(user?.role);
  const { data: departamentos } = useDepartments(isAdmin);
  const { isGed } = useModoUso();

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(isGed ? gedSchema : baseSchema),
    defaultValues: {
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

  useEffect(() => {
    if (user?.selectedDepartmentId) {
      setValue('departamentoId', user.selectedDepartmentId);
    }
  }, [user?.selectedDepartmentId, setValue]);

  const watchedDepartamentoId = watch('departamentoId');
  const watchedDepartamentoIdOrUndefined =
    watchedDepartamentoId === '' ? undefined : watchedDepartamentoId;
  const { data: classes } = useClasses();
  const { data: dossies } = useDossieOptions(watchedDepartamentoIdOrUndefined);
  // Documento em Dossiê não tem Classe própria: usa a do Dossiê.
  const emDossie = !!watch('dossieId');

  useEffect(() => {
    setValue('classeId', '');
    setValue('dossieId', '');
  }, [watchedDepartamentoId, setValue]);

  // "Apenas repositório" (sem departamento nem Classe) só existe no RED.
  const departamentoOptions = [
    ...(isGed ? [] : [{ value: '', label: 'Nenhum (apenas repositório)' }]),
    ...(isAdmin
      ? (departamentos ?? []).map((d) => ({ value: d.id, label: d.nome }))
      : (user?.departamentos ?? [])
          .filter((d) => d.id === user?.selectedDepartmentId)
          .map((d) => ({ value: d.id, label: d.nome }))),
  ];
  const classeOptions = classesSelecionaveis(classes ?? [], watchedDepartamentoIdOrUndefined).map(
    (c) => ({ value: c.id, label: rotuloClasse(c) }),
  );
  const dossieOptions = [
    { value: '', label: 'Nenhum (avulso)' },
    ...(dossies ?? []).map((d) => ({ value: d.id, label: d.nome })),
  ];

  function validateAndSetFile(candidate: File | undefined | null) {
    if (!candidate) return;
    if (candidate.size > MAX_FILE_SIZE) {
      setFileError('Documento maior que 25MB. Escolha um documento menor.');
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(candidate.type)) {
      setFileError('Tipo de documento não permitido. Use PDF, Word, Excel, imagens ou texto.');
      return;
    }
    setFileError(null);
    setFile(candidate);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    validateAndSetFile(e.dataTransfer.files[0]);
  }

  // Com outros campos inválidos o onSubmit não roda: avisa da falta do documento também.
  function onInvalid() {
    if (!file) setFileError('Selecione um documento para protocolar');
  }

  function onSubmit(data: FormData) {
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
        departamentoId: data.departamentoId === '' ? undefined : data.departamentoId,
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
      {/* Dropzone */}
      <div>
        <label className="block text-sm text-muted-foreground mb-1.5">
          Documento <span className="text-danger">*</span>
        </label>
        <input
          ref={fileInputRef}
          type="file"
          accept={ALLOWED_EXTENSIONS}
          className="sr-only"
          onChange={(e) => validateAndSetFile(e.target.files?.[0])}
        />
        {file ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3">
            <FileText className="h-8 w-8 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              aria-label="Remover documento"
              className="shrink-0 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              isDragging
                ? 'border-primary bg-primary-soft'
                : 'border-border hover:border-muted-foreground'
            }`}
          >
            <Upload className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium text-muted-foreground">
              Arraste um documento ou clique para selecionar
            </p>
            <p className="text-xs text-muted-foreground">
              PDF, Word, Excel, imagens ou texto — máx. 25MB
            </p>
          </div>
        )}
        {fileError && <p className="text-danger text-xs mt-1">{fileError}</p>}
      </div>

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
        <div>
          <label className="block text-sm text-muted-foreground mb-1">Departamento</label>
          <Controller
            name="departamentoId"
            control={control}
            render={({ field }) => (
              <Combobox
                value={field.value}
                onValueChange={field.onChange}
                options={departamentoOptions}
                placeholder="Selecione o departamento"
                error={!!errors.departamentoId}
              />
            )}
          />
          {errors.departamentoId && (
            <p className="text-danger text-xs mt-1">{errors.departamentoId.message}</p>
          )}
        </div>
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
                placeholder={watchedDepartamentoId ? 'Selecione a Classe' : 'Selecione um departamento primeiro'}
                disabled={!watchedDepartamentoId || emDossie}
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
                disabled={!watchedDepartamentoId}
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
          className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-lg transition-colors disabled:opacity-50"
        >
          {upload.isPending ? 'Protocolando…' : 'Protocolar Documento'}
        </button>
      </div>
    </form>
  );
}
