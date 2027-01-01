'use client';

import type { DocumentoEscolhido } from './documentos-escolhidos';
import { DocumentoDaLista, type CamposDeTodos } from './documento-da-lista';
import { nomeSchema } from './upload-document-schema';

interface Props {
  readonly documentos: readonly DocumentoEscolhido[];
  readonly deTodos: CamposDeTodos;
  /** Só depois da primeira tentativa de protocolar. */
  readonly mostrarErros: boolean;
  readonly onAjustar: (documento: DocumentoEscolhido) => void;
  readonly onRemover: (id: string) => void;
}

/** O que falta no nome de um documento, ou nada. */
function erroDoNome({ nome }: DocumentoEscolhido): string | undefined {
  return nomeSchema.safeParse(nome).error?.issues[0]?.message;
}

/** A posição do primeiro com o nome por corrigir, ou -1. */
export const posicaoSemNome = (documentos: readonly DocumentoEscolhido[]) =>
  documentos.findIndex((documento) => erroDoNome(documento) !== undefined);

export const focarNome = (posicao: number) => document.getElementById(`documento-${posicao}-nome`)?.focus();

/** Os documentos escolhidos, cada um com o nome e o que muda nele em relação aos campos de todos. */
export function ListaDeDocumentos({ documentos, deTodos, mostrarErros, onAjustar, onRemover }: Props) {
  return (
    <ul className="space-y-3">
      {documentos.map((documento, posicao) => (
        <li key={documento.id}>
          <DocumentoDaLista
            campo={`documento-${posicao}`}
            documento={documento}
            deTodos={deTodos}
            erro={mostrarErros ? erroDoNome(documento) : undefined}
            onAjustar={onAjustar}
            onRemover={() => onRemover(documento.id)}
          />
        </li>
      ))}
    </ul>
  );
}
