'use client';

import { useRef, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { nomeDoDocumentoPeloFicheiro } from '@ged/utils';
import type { DocumentoProtocoladoDto } from '@/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useAuth } from '@/hooks/use-auth';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { FormSection } from '@/components/ui/form-section';
import { LeavePageGuard } from '@/components/ui/leave-page-guard';
import { ReadOnlyField } from '@/components/ui/read-only-field';
import { ConfidentialitySection } from './confidentiality-section';
import { DepartamentoField } from './departamento-field';
import { DocumentoDropzone } from './documento-dropzone';
import { AcoesDoProtocolo, AvisoDepartamentoTrocado } from './acoes-do-protocolo';
import { FalhaDoEnvio, ProgressoDoEnvio } from './envio-do-protocolo';
import { NomeDescricaoFields } from './nome-descricao-fields';
import { OndeGuardarFields } from './onde-guardar-fields';
import { ProtocoloFields } from './protocolo-fields';
import { useEnvioDoProtocolo } from './use-envio-do-protocolo';
import { ValidadeField } from './validade-field';
import { baseSchema, gedSchema, valoresIniciais, type UploadDocumentFormData } from './upload-document-schema';

interface Props {
  readonly onRegistrado: (documento: DocumentoProtocoladoDto) => void;
}

export function UploadDocumentForm({ onRegistrado }: Props) {
  const envio = useEnvioDoProtocolo(onRegistrado);
  const { user } = useAuth();
  const { department: ativo } = useActiveDepartment();
  // O departamento em que o formulário foi aberto. Trocado em outra aba, a tela fica com o que foi
  // digitado (ver `useDepartmentSwitch`), e o envio espera a pessoa dizer para onde vai.
  const [destino, setDestino] = useState(ativo);
  const trocado = !!ativo && ativo.id !== destino?.id;
  const { temNoDepartamento } = usePermissions();
  const canManageConfidentiality = temNoDepartamento('GERENCIAR_NIVEL_ACESSO');
  const { isGed } = useModoUso();

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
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
    // No outro, o perfil talvez não abra os Sigilosos: a API tira a liberação se não for preciso.
    const acesso = getValues('confidentiality');
    if (acesso.nivelAcesso === 'SIGILOSO' && user?.id) {
      setValue('confidentiality', { ...acesso, accessUserIds: [...new Set([user.id, ...acesso.accessUserIds])] });
    }
  }

  // Com outros campos inválidos o onSubmit não roda: avisa da falta do documento também.
  function onInvalid() {
    if (!file) setFileError('Selecione um documento para protocolar');
  }

  function onSubmit(data: UploadDocumentFormData) {
    if (!file) return onInvalid();
    if (!trocado && destino) envio.enviar(file, data, destino.id);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate>
      {/* Trocar de departamento ou sair descarta o que foi preenchido: pergunta antes. */}
      <LeavePageGuard active={isDirty || file !== null} />
      <fieldset disabled={envio.isPending} className="min-w-0 space-y-6">
        <DocumentoDropzone
          file={file}
          fileError={fileError}
          onFileChange={escolherFicheiro}
          onFileError={setFileError}
          disabled={envio.isPending}
        />

        <FormSection title="Identificação">
          <NomeDescricaoFields
            nome={register('nome')}
            descricao={register('descricao')}
            errors={{ nome: errors.nome?.message, descricao: errors.descricao?.message }}
            exemploNome="Vem do documento escolhido"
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
                departamentoId={destino?.id ?? null}
                errors={{
                  nivelAcesso: errors.confidentiality?.nivelAcesso?.message,
                  accessUserIds: errors.confidentiality?.accessUserIds?.message,
                  fundamento: errors.confidentiality?.fundamento?.message,
                  fundamentoTexto: errors.confidentiality?.fundamentoTexto?.message,
                }}
              />
            )}
          />
        </FormSection>
      </fieldset>

      <div className="mt-6 space-y-4 border-t border-border pt-5">
        {trocado && !envio.isPending && (
          <AvisoDepartamentoTrocado ativo={ativo.nome} destino={destino?.nome} onUsarAtivo={usarDepartamentoAtivo} />
        )}
        {envio.isPending && <ProgressoDoEnvio percent={envio.progresso} />}
        {envio.falha !== null && !envio.isPending && <FalhaDoEnvio error={envio.falha} />}
        {isSubmitted && (!isValid || !file) && !envio.isPending && (
          <p className="text-sm text-danger">Confira os campos destacados acima.</p>
        )}
        <AcoesDoProtocolo isPending={envio.isPending} bloqueado={trocado} />
      </div>
    </form>
  );
}
