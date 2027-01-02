'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentoProtocoladoDto } from '@/types';
import { useModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { EnvioIds } from '@/lib/envio-id';
import { LeavePageGuard } from '@/components/ui/leave-page-guard';
import { AcessoDoProtocolo } from './acesso-do-protocolo';
import { AcoesDoProtocolo, AvisoDepartamentoTrocado } from './acoes-do-protocolo';
import { DocumentoDropzone } from './documento-dropzone';
import type { DocumentoEscolhido } from './documentos-escolhidos';
import { FalhaDoEnvio, ProgressoDoEnvio } from './envio-do-protocolo';
import { IdentificacaoDoProtocolo } from './identificacao-do-protocolo';
import { JaProtocolados } from './ja-protocolados';
import { ListaDeDocumentos, posicaoSemNome, focarNome } from './lista-de-documentos';
import { OndeGuardarDoProtocolo } from './onde-guardar-do-protocolo';
import { pedidoDoProtocolo, pedidosDeVarios } from './pedido-do-protocolo';
import { ResultadoDeVarios } from './resultado-de-varios';
import { esquemaDoProtocolo, valoresIniciais, type UploadDocumentFormData } from './upload-document-schema';
import { useDestinoDoProtocolo } from './use-destino-do-protocolo';
import { useDocumentosEscolhidos } from './use-documentos-escolhidos';
import { foiRegistrado, useEnvioDeVarios } from './use-envio-de-varios';
import { useEnvioDoProtocolo } from './use-envio-do-protocolo';

interface Props {
  /** Um só, registrado. Com vários, o resultado aparece aqui mesmo. */
  readonly onRegistrado: (documento: DocumentoProtocoladoDto) => void;
  /** Depois de vários: um formulário em branco. */
  readonly onNovo: () => void;
  /** O envio de vários, ou o resultado dele, está na tela no lugar do formulário. */
  readonly onLote?: (aberto: boolean) => void;
}

export function UploadDocumentForm({ onRegistrado, onNovo, onLote }: Props) {
  const [envioIds] = useState(() => new EnvioIds());
  const envio = useEnvioDoProtocolo(envioIds, onRegistrado);
  const lote = useEnvioDeVarios(envioIds);
  useEffect(() => onLote?.(lote.aberto), [onLote, lote.aberto]);
  const podeMudarNivel = usePermissions().temNoDepartamento('GERENCIAR_NIVEL_ACESSO');
  const { isGed } = useModoUso();
  const formRef = useRef<HTMLFormElement>(null);

  const [documentos, setDocumentos] = useState<readonly DocumentoEscolhido[]>([]);
  const varios = documentos.length > 1;
  const form = useForm<UploadDocumentFormData>({
    resolver: zodResolver(esquemaDoProtocolo({ isGed, varios })),
    defaultValues: valoresIniciais(),
  });
  const { isDirty, isSubmitted, isValid } = form.formState;
  const registrados = lote.envios.filter(foiRegistrado);
  const escolhidos = useDocumentosEscolhidos(form, documentos, setDocumentos, registrados.map(({ pedido }) => pedido.id));
  const { ativo, destino, trocado, usarAtivo } = useDestinoDoProtocolo(form);
  const [protocolo, validade] = useWatch({ control: form.control, name: ['protocolo', 'validade'] });

  const incompleto = !isValid || documentos.length === 0 || (varios && posicaoSemNome(documentos) !== -1);

  // Com outros campos inválidos o onSubmit não roda: avisa da falta do documento também.
  function onInvalid() {
    if (documentos.length === 0) escolhidos.setErros(['Selecione um documento para protocolar']);
  }

  function onSubmit(data: UploadDocumentFormData) {
    const [primeiro] = documentos;
    if (!primeiro) return onInvalid();
    const semNome = varios ? posicaoSemNome(documentos) : -1;
    if (semNome !== -1) return focarNome(semNome);
    if (trocado || !destino) return;
    // Com algum já registrado, o que faltou segue junto deles, mesmo sozinho.
    if (varios || registrados.length > 0) {
      envio.esquecerFalha(); // a de um envio anterior, de um só
      lote.enviar(pedidosDeVarios(documentos, data, destino.id));
    } else envio.enviar(pedidoDoProtocolo(primeiro.file, data, destino.id));
  }

  function corrigir() {
    flushSync(() => {
      escolhidos.manter(lote.envios.filter((item) => !foiRegistrado(item)).map(({ pedido }) => pedido.id));
      lote.fechar();
    });
    formRef.current?.focus();
  }

  return (
    <>
      {/* Trocar de departamento ou sair descarta o que foi preenchido, e para o envio: pergunta antes. */}
      <LeavePageGuard
        active={lote.aberto ? lote.enviando || registrados.length < lote.envios.length : isDirty || documentos.length > 0}
        {...(lote.enviando && {
          title: 'Sair durante o envio?',
          description: 'Os documentos que ainda não foram enviados não serão protocolados.',
          confirmLabel: 'Sair e parar o envio',
          cancelLabel: 'Continuar aqui',
          onLeave: lote.parar,
        })}
      />
      {lote.aberto && (
        <ResultadoDeVarios
          envios={lote.envios}
          enviando={lote.enviando}
          progresso={lote.progresso}
          onTentarDeNovo={lote.tentarDeNovo}
          onCorrigir={corrigir}
          onNovo={onNovo}
        />
      )}
      <form
        ref={formRef}
        tabIndex={-1}
        hidden={lote.aberto}
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        noValidate
        className="focus:outline-none"
      >
        <fieldset disabled={envio.isPending} className="min-w-0 space-y-6">
          {!lote.aberto && <JaProtocolados envios={registrados} />}
          <DocumentoDropzone
            documentos={documentos}
            erros={escolhidos.erros}
            onEscolher={escolhidos.escolher}
            onRemover={escolhidos.remover}
            disabled={envio.isPending}
            lista={(remover) => (
              <ListaDeDocumentos
                documentos={documentos}
                deTodos={{ ...protocolo, tipoDocumentalId: protocolo.tipoDocumentalId ?? '', validade }}
                mostrarErros={isSubmitted}
                onAjustar={escolhidos.ajustar}
                onRemover={remover}
              />
            )}
          />
          <IdentificacaoDoProtocolo form={form} varios={varios} />
          <OndeGuardarDoProtocolo form={form} destino={destino} trocado={trocado} podeMudarNivel={podeMudarNivel} />
          <AcessoDoProtocolo form={form} departamentoId={destino?.id} podeMudarNivel={podeMudarNivel} />
        </fieldset>

        <div className="mt-6 space-y-4 border-t border-border pt-5">
          {trocado && ativo && !envio.isPending && (
            <AvisoDepartamentoTrocado ativo={ativo.nome} destino={destino?.nome} onUsarAtivo={usarAtivo} />
          )}
          {envio.isPending && <ProgressoDoEnvio percent={envio.progresso} />}
          {envio.falha !== null && !envio.isPending && <FalhaDoEnvio error={envio.falha} />}
          {isSubmitted && incompleto && !envio.isPending && (
            <p className="text-sm text-danger">Confira os campos destacados acima.</p>
          )}
          <AcoesDoProtocolo quantidade={documentos.length} isPending={envio.isPending} bloqueado={trocado} />
        </div>
      </form>
    </>
  );
}
