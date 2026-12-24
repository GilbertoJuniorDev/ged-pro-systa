'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { detectarTipoDocumento } from '@ged/utils';
import type { PublicDocumentDto, RegisterAccessInput } from '@/types';
import { useRegisterAccess } from '@/hooks/use-public-documents';
import { Dialog } from '@/components/ui/dialog';
import { mensagemDaFalhaNoDownload } from '@/lib/falha-no-download';
import { downloadPublicFile } from '@/lib/public-download';
import { saveVisitante } from './use-portal-download';
import { cadastroDownloadSchema, type CadastroDownloadFormData } from './cadastro-download-schema';
import { CadastroDownloadFields } from './cadastro-download-fields';

interface CadastroDownloadModalProps {
  readonly document: PublicDocumentDto;
  readonly onClose: () => void;
}

// Formulário de pré-cadastro (RHF + zod) exigido para baixar documentos com
// exigeCadastro=true. O tipo (CPF/CNPJ) é auto-detectado pela contagem de dígitos
// enquanto o usuário digita (11 → CPF, 14 → CNPJ) via detectarTipoDocumento — optamos por
// essa abordagem em vez de um toggle explícito para reduzir o número de campos do form.
export function CadastroDownloadModal({ document: doc, onClose }: CadastroDownloadModalProps) {
  const registerAccess = useRegisterAccess();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
  } = useForm<CadastroDownloadFormData>({
    resolver: zodResolver(cadastroDownloadSchema),
    defaultValues: { email: '', nome: '', documento: '' },
  });

  function onSubmit(data: CadastroDownloadFormData) {
    const tipoDocumento = detectarTipoDocumento(data.documento);
    if (!tipoDocumento) return; // inatingível: já validado pelo schema acima

    const input: RegisterAccessInput = {
      email: data.email,
      nome: data.nome,
      documento: data.documento,
      tipoDocumento,
    };

    registerAccess.mutate(
      { documentId: doc.id, input },
      {
        onSuccess: ({ downloadToken }) => {
          saveVisitante(input);
          void downloadPublicFile(doc.id, doc.arquivoNome, downloadToken).catch((error: unknown) => {
            toast.error(mensagemDaFalhaNoDownload(error));
          });
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      title="Cadastro para download"
      description={
        <>
          <p>Este documento exige um cadastro rápido antes do download.</p>
          <p className="mt-2 font-medium text-primary">{doc.nome}</p>
        </>
      }
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel="Cadastrar e baixar"
      pendingLabel="Enviando…"
      isPending={registerAccess.isPending}
      isDirty={isDirty}
    >
      <CadastroDownloadFields register={register} control={control} errors={errors} />
    </Dialog>
  );
}
