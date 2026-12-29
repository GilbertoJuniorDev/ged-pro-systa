'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DOCUMENT_FASE } from '@ged/types';
import type { DocumentDto, UpdateDocumentInput } from '@/types';
import { useUpdateDocument } from '@/hooks/use-documents';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useOpcoesDeDossie } from '@/hooks/use-opcoes-do-acervo';
import { Combobox } from '@/components/ui/combobox';
import { Dialog } from '@/components/ui/dialog';
import { InfoNote } from '@/components/ui/info-note';
import { ClasseField } from './classe-field';
import { rotuloAlterarClassificacao } from './atos-de-classificacao';
import { DepartamentoField } from './departamento-field';
import { DepartamentoDoDocumentoField, useDestinosDoDocumento } from './departamento-do-documento-field';

const schema = z.object({
  departamentoId: z.string(),
  classeId: z.string().optional().or(z.literal('')),
  dossieId: z.string().optional().or(z.literal('')),
});

type FormData = z.infer<typeof schema>;

interface Props {
  document: DocumentDto;
  onClose: () => void;
}

export function EditDocumentClassificationDialog({ document, onClose }: Props) {
  const updateDocument = useUpdateDocument();
  const { departmentId } = useActiveDepartment();
  const destinos = useDestinosDoDocumento();
  const { isGed } = useModoUso();
  const rotulo = isGed ? 'Classe' : 'Categoria';
  const nomeDepartamento = useDepartmentName();
  const podeClassificar = document.acoes?.includes('CLASSIFICAR') === true;
  // Quem só classifica muda a Classe, e nem o departamento nem o Dossiê.
  const podeEditar = document.acoes?.includes('EDITAR_DOCUMENTOS') === true;
  // Quem o edita por um departamento adicional não muda o dono.
  const podeMudarDepartamento = document.acoes?.includes('MUDAR_DEPARTAMENTO') === true;

  // Documento ainda sem departamento: sugere o Departamento ativo, se a pessoa pode protocolar nele.
  const vaiReceberDepartamento = document.departamentoId === null && podeMudarDepartamento;
  const sugerido = destinos.find(({ id }) => id === departmentId)?.id ?? '';
  // Em Dossiê, a Classe é a do Dossiê: ao sair dele, o documento fica sem nenhuma até receber outra.
  const classePropria = document.dossieId === null ? (document.classeId ?? '') : '';

  const {
    handleSubmit,
    control,
    watch,
    setValue,
    setError,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      departamentoId: document.departamentoId ?? (vaiReceberDepartamento ? sugerido : ''),
      classeId: classePropria,
      dossieId: document.dossieId ?? '',
    },
  });

  // Documento em Dossiê não tem Classe própria: usa a do Dossiê.
  const dossieId = watch('dossieId') ?? '';
  const emDossie = dossieId !== '';
  const departamentoId = watch('departamentoId') || undefined;
  const dossies = useOpcoesDeDossie({ query: { departamentoId }, value: dossieId });

  function onSubmit(data: FormData) {
    if (data.departamentoId === '' && vaiReceberDepartamento && destinos.length > 0) {
      setError('departamentoId', { message: 'Selecione o departamento' });
      return;
    }
    const departamentoChanged = data.departamentoId !== (document.departamentoId ?? '');
    const classeChanged = !data.dossieId && !!data.classeId && data.classeId !== classePropria;
    const dossieChanged = data.dossieId !== (document.dossieId ?? '');
    if (!departamentoChanged && !classeChanged && !dossieChanged) {
      onClose();
      return;
    }
    const payload: UpdateDocumentInput = {
      ...(departamentoChanged ? { departamentoId: data.departamentoId } : {}),
      ...(classeChanged ? { classeId: data.classeId } : {}),
      ...(dossieChanged ? { dossieId: data.dossieId === '' ? null : data.dossieId } : {}),
    };
    updateDocument.mutate({ id: document.id, payload }, { onSuccess: onClose });
  }

  return (
    <Dialog
      title={rotuloAlterarClassificacao(document, isGed)}
      description={
        vaiReceberDepartamento
          ? `"${document.nome}" está sem departamento. Ao salvar, ele vai para o departamento escolhido.`
          : `"${document.nome}"`
      }
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Salvar"
      pendingLabel="Salvando…"
      isPending={updateDocument.isPending}
      isDirty={isDirty}
    >
      {/* A API recusa trocar a Temporalidade depois da Corrente; o que a mantém ainda vale. */}
      {isGed && document.fase !== DOCUMENT_FASE.CORRENTE && (
        <InfoNote>
          <p>
            Este documento está fora da Fase Corrente. Só é aceita uma mudança que mantenha a
            Temporalidade dele, como levá-lo a um Dossiê com a mesma versão.
          </p>
        </InfoNote>
      )}

      <Controller
        name="departamentoId"
        control={control}
        render={({ field }) =>
          podeMudarDepartamento ? (
            <DepartamentoDoDocumentoField
              document={document}
              value={field.value}
              onChange={(id) => {
                field.onChange(id);
                // Os Dossiês são do outro departamento.
                setValue('dossieId', id === document.departamentoId ? (document.dossieId ?? '') : '', { shouldDirty: true });
              }}
              error={errors.departamentoId?.message}
            />
          ) : (
            <DepartamentoField
              nome={document.departamentoNome ?? nomeDepartamento(document.departamentoId) ?? '—'}
              hint="Só muda para quem pode editar os documentos do departamento dele."
            />
          )
        }
      />

      <Controller
        name="classeId"
        control={control}
        render={({ field }) => (
          <ClasseField
            id="classificacao-classeId"
            label={rotulo}
            placeholder={`Selecione a ${rotulo}`}
            departamentoId={departamentoId}
            value={emDossie ? '' : field.value}
            onChange={field.onChange}
            disabled={emDossie || !podeClassificar}
            error={errors.classeId?.message}
            hint={
              emDossie
                ? `O documento usa a ${rotulo} do Dossiê.`
                : podeClassificar
                  ? undefined
                  : `Só quem pode classificar este documento muda a ${rotulo}.`
            }
          />
        )}
      />

      <div>
        <label htmlFor="classificacao-dossieId" className="mb-1 block text-sm text-muted-foreground">
          Dossiê
        </label>
        <Controller
          name="dossieId"
          control={control}
          render={({ field }) => (
            <Combobox
              id="classificacao-dossieId"
              value={field.value ?? ''}
              onValueChange={field.onChange}
              options={[{ value: '', label: 'Nenhum (avulso)' }, ...dossies.options]}
              onSearch={dossies.onSearch}
              placeholder="Nenhum (avulso)"
              disabled={!podeEditar || dossies.semAcesso}
            />
          )}
        />
        {!podeEditar ? (
          <p className="mt-1 text-xs text-muted-foreground">Só muda para quem pode editar este documento.</p>
        ) : dossies.semAcesso ? (
          <p className="mt-1 text-xs text-muted-foreground">Só quem vê este dossiê pode tirar o documento dele.</p>
        ) : (
          !podeClassificar &&
          document.classe !== null && (
            <p className="mt-1 text-xs text-muted-foreground">
              {`Como você não classifica este documento, a troca só é aceita se a ${rotulo} dele continuar a mesma.`}
            </p>
          )
        )}
      </div>
    </Dialog>
  );
}
