'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { nomeDoDocumentoPeloFicheiro } from '@ged/utils';
import type { DocumentoProtocoladoDto } from '@/types';
import { useUploadDocument } from '@/hooks/use-documents';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { ApiError } from '@/lib/api-client';
import { EnvioIds } from '@/lib/envio-id';
import { FormSection } from '@/components/ui/form-section';
import { InfoNote } from '@/components/ui/info-note';
import { LeavePageGuard } from '@/components/ui/leave-page-guard';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { ConfidentialitySection } from './confidentiality-section';
import { DepartamentoField } from './departamento-field';
import { DocumentoDropzone } from './documento-dropzone';
import { FalhaDoEnvio, ProgressoDoEnvio } from './envio-do-protocolo';
import { somenteDigitos } from './interessado-fields';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { OndeGuardarFields } from './onde-guardar-fields';
import { ProtocoloFields } from './protocolo-fields';
import { ValidadeField } from './validade-field';
import { baseSchema, gedSchema, valoresIniciais, type UploadDocumentFormData } from './upload-document-schema';

interface Props {
  readonly onRegistrado: (documento: DocumentoProtocoladoDto) => void;
}

export function UploadDocumentForm({ onRegistrado }: Props) {
  const upload = useUploadDocument();
  const { department: ativo } = useActiveDepartment();
  // O departamento em que o formulário foi aberto. Trocado em outra aba, a tela fica com o que foi
  // digitado (ver `useDepartmentSwitch`), e o envio espera a pessoa dizer para onde vai.
  const [destino, setDestino] = useState(ativo);
  const trocado = !!ativo && ativo.id !== destino?.id;
  const { hasPermission } = usePermissions();
  const canManageConfidentiality = hasPermission('DOCUMENTS_MANAGE_CONFIDENTIALITY');
  const { isGed } = useModoUso();

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [falha, setFalha] = useState<unknown>(null);
  const [envioIds] = useState(() => new EnvioIds());
  const enviando = useRef(false);
  const nomeSugerido = useRef('');

  const form = useForm<UploadDocumentFormData>({
    resolver: zodResolver(isGed ? gedSchema : baseSchema),
    defaultValues: valoresIniciais(),
  });
  const {
    register,
    handleSubmit,
    control,
    getValues,
    setValue,
    formState: { errors, isDirty, isSubmitted, isValid },
  } = form;

  function escolherFicheiro(escolhido: File | null) {
    setFile(escolhido);
    // Só preenche o nome vazio ou o que ele mesmo sugeriu: o digitado é da pessoa.
    const atual = getValues('nome');
    if (atual.trim() !== '' && atual !== nomeSugerido.current) return;
    nomeSugerido.current = escolhido ? nomeDoDocumentoPeloFicheiro(escolhido.name) : '';
    setValue('nome', nomeSugerido.current, { shouldDirty: true, shouldValidate: isSubmitted });
  }

  function usarDepartamentoAtivo() {
    setDestino(ativo);
    // Eram do outro departamento.
    for (const campo of ['arquivoId', 'dossieId', 'classeId'] as const) setValue(campo, '', { shouldDirty: true });
  }

  // Com outros campos inválidos o onSubmit não roda: avisa da falta do documento também.
  function onInvalid() {
    if (!file) setFileError('Selecione um documento para protocolar');
  }

  function onSubmit(data: UploadDocumentFormData) {
    if (!file) return onInvalid();
    // O segundo clique chega antes de o botão ser desabilitado.
    if (enviando.current || trocado) return;
    enviando.current = true;
    setFalha(null);
    upload.mutate(
      {
        file,
        envioId: envioIds.de(file),
        nome: data.nome,
        descricao: data.descricao || undefined,
        validade: data.validade || undefined,
        nivelAcesso: data.confidentiality.nivelAcesso,
        departamentoId: destino?.id,
        classeId: data.avulso && data.classeId ? data.classeId : undefined,
        dossieId: data.avulso ? undefined : data.dossieId,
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
      {
        onSuccess: onRegistrado,
        onError: (error) => {
          // Recusado de vez por este id (ex.: já registrado e excluído): o próximo é outro envio.
          if (error instanceof ApiError && error.statusCode === 409) envioIds.esquecer(file);
          setFalha(error);
        },
        onSettled: () => {
          enviando.current = false;
        },
      },
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate>
      {/* Trocar de departamento ou sair descarta o que foi preenchido: pergunta antes. */}
      <LeavePageGuard active={isDirty || file !== null} />
      <fieldset disabled={upload.isPending} className="min-w-0 space-y-6">
        <DocumentoDropzone
          file={file}
          fileError={fileError}
          onFileChange={escolherFicheiro}
          onFileError={setFileError}
          disabled={upload.isPending}
        />

        <FormSection title="Identificação">
          <NomeDescricaoFields
            nome={register('nome')}
            descricao={register('descricao')}
            errors={{ nome: errors.nome?.message, descricao: errors.descricao?.message }}
            exemploNome="Vem do documento escolhido, e você pode mudar"
            exemploDescricao="Descreva o conteúdo do documento…"
          />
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
          <Controller
            name="validade"
            control={control}
            render={({ field }) => <ValidadeField value={field.value} onChange={field.onChange} />}
          />
        </FormSection>

        <FormSection title="Onde guardar">
          {trocado && destino ? (
            <ReadOnlyField
              label="Departamento"
              value={destino.nome}
              hint="É o departamento em que você começou este protocolo."
            />
          ) : (
            <DepartamentoField />
          )}
          <OndeGuardarFields
            form={form}
            departamentoId={destino?.id}
            podeMudarNivel={canManageConfidentiality}
          />
        </FormSection>

        <FormSection title="Acesso">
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
        </FormSection>
      </fieldset>

      <div className="mt-6 space-y-4 border-t border-border pt-5">
        {trocado && !upload.isPending && (
          <InfoNote>
            <p>
              O Departamento ativo agora é {ativo.nome}, trocado em outra aba, e este protocolo começou em{' '}
              {destino?.nome ?? 'outro departamento'}. Para continuar aqui, use {ativo.nome} e escolha de novo onde
              guardar.
            </p>
            <button
              type="button"
              onClick={usarDepartamentoAtivo}
              className="min-h-11 cursor-pointer font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Usar {ativo.nome}
            </button>
          </InfoNote>
        )}
        {upload.isPending && <ProgressoDoEnvio percent={upload.progresso} />}
        {falha !== null && !upload.isPending && <FalhaDoEnvio error={falha} />}
        {isSubmitted && (!isValid || !file) && !upload.isPending && (
          <p className="text-sm text-danger">Confira os campos destacados acima.</p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href="/documents"
            className="flex min-h-11 items-center justify-center rounded-pill px-5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancelar
          </Link>
          <button
            type="submit"
            disabled={upload.isPending || trocado}
            className="min-h-11 cursor-pointer rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
          >
            {upload.isPending ? 'Protocolando…' : 'Protocolar Documento'}
          </button>
        </div>
      </div>
    </form>
  );
}
