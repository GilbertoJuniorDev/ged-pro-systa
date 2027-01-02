'use client';

import { useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { nomeDoDocumentoPeloFicheiro } from '@ged/utils';
import { juntarDocumentos, type DocumentoEscolhido } from './documentos-escolhidos';
import type { UploadDocumentFormData } from './upload-document-schema';

/**
 * O que fazer com os documentos escolhidos para protocolar. Sozinho, o documento usa os campos do formulário, com o nome.
 * Com mais de um, cada um tem o próprio nome e o que mudou nele. Ao passar de um caso ao outro nada do
 * que a pessoa digitou se perde.
 */
export function useDocumentosEscolhidos(
  { getValues, setValue, trigger, formState: { isSubmitted } }: UseFormReturn<UploadDocumentFormData>,
  documentos: readonly DocumentoEscolhido[],
  setDocumentos: (documentos: readonly DocumentoEscolhido[]) => void,
  /** Os que já têm Número de protocolo: saíram da lista, e não voltam a ela. */
  registrados: readonly string[],
) {
  const [erros, setErros] = useState<readonly string[]>([]);
  const nomeSugerido = useRef('');
  const varios = documentos.length > 1;

  // O nome do formulário só é exigido de um documento sozinho.
  useEffect(() => {
    if (isSubmitted) void trigger();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao passar de um a vários, ou de volta
  }, [varios]);

  function trocar(novos: readonly DocumentoEscolhido[]): void {
    const nome = getValues('nome');
    const [unico, ...demais] = novos;
    if (unico && demais.length > 0) {
      // O que está no formulário antes de haver mais de um é do primeiro. Um ajuste de quando já houve vários
      // passou ao formulário, e é lá que pode ter mudado.
      const primeiro = { ...unico, nome: nome.trim() === '' ? unico.nome : nome, ajustes: {} };
      setDocumentos(varios ? novos : [primeiro, ...demais]);
      return;
    }
    const digitado = nome.trim() !== '' && nome !== nomeSugerido.current;
    setDocumentos(novos);
    if (varios && unico) return voltarAoFormulario(unico);
    // Só preenche o nome vazio ou o que ele mesmo sugeriu: o digitado é da pessoa.
    if (digitado) return;
    nomeSugerido.current = unico?.nome ?? '';
    setValue('nome', nomeSugerido.current, { shouldDirty: true, shouldValidate: isSubmitted });
  }

  /** Sobrou um: o que era só dele passa ao formulário. */
  function voltarAoFormulario({ file, nome, ajustes }: DocumentoEscolhido): void {
    nomeSugerido.current = nomeDoDocumentoPeloFicheiro(file.name);
    setValue('nome', nome, { shouldDirty: true });
    const { validade, ...doProtocolo } = ajustes;
    if (validade !== undefined) setValue('validade', validade, { shouldDirty: true });
    setValue('protocolo', { ...getValues('protocolo'), ...doProtocolo }, { shouldDirty: true });
  }

  function escolher(files: readonly File[]): void {
    const { documentos: novos, recusas } = juntarDocumentos(documentos, files, registrados);
    setErros(recusas);
    if (novos.length > documentos.length) trocar(novos);
  }

  function remover(id: string): void {
    setErros([]);
    trocar(documentos.filter((documento) => documento.id !== id));
  }

  function ajustar(ajustado: DocumentoEscolhido): void {
    setDocumentos(documentos.map((documento) => (documento.id === ajustado.id ? ajustado : documento)));
  }

  /** Fica só com estes, como estavam: os que faltou registrar. */
  function manter(ids: readonly string[]): void {
    trocar(documentos.filter(({ id }) => ids.includes(id)));
  }

  return { erros, setErros, escolher, remover, ajustar, manter };
}
