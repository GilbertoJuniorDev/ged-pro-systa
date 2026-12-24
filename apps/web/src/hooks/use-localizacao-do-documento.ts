'use client';

import type { ArquivoDto, DocumentDto, DossieDto } from '@/types';
import { useArquivo } from './use-arquivos';
import { useDossie } from './use-dossies';

/**
 * Um Dossiê ou Arquivo que o Documento tem (`aberto`) ou por que não aparece. Quem decide o acesso
 * é a API do próprio item: sem ele, a resposta é 404 e nem o nome chega aqui.
 */
export type Guarda<T> =
  | { readonly estado: 'nenhum' | 'carregando' | 'sem-acesso' | 'erro'; readonly item?: undefined }
  | { readonly estado: 'aberto'; readonly item: T };

export interface LocalizacaoDoDocumento {
  readonly dossie: Guarda<DossieDto>;
  /** O do Dossiê: um Documento não fica direto num Arquivo. */
  readonly arquivo: Guarda<ArquivoDto>;
}

function guarda<T>(id: string | null, { data, error }: { readonly data: T | undefined; readonly error: Error | null }): Guarda<T> {
  if (id === null) return { estado: 'nenhum' };
  // Antes do que já foi lido: quem perdeu o acesso deixa de ver o nome.
  if (error && 'statusCode' in error && error.statusCode === 404) return { estado: 'sem-acesso' };
  if (data !== undefined) return { estado: 'aberto', item: data };
  return { estado: error ? 'erro' : 'carregando' };
}

export function useLocalizacaoDoDocumento(document: Pick<DocumentDto, 'dossieId'>): LocalizacaoDoDocumento {
  const consultaDossie = useDossie(document.dossieId ?? undefined);
  const dossie = guarda(document.dossieId, consultaDossie);
  const arquivoId = dossie.item?.arquivoId ?? null;
  const consultaArquivo = useArquivo(arquivoId ?? undefined);

  // Sem o Dossiê não se sabe se há Arquivo: vale para os dois a mesma razão.
  return { dossie, arquivo: dossie.estado === 'aberto' ? guarda(arquivoId, consultaArquivo) : { estado: dossie.estado } };
}

/** Endereço do Dossiê no Acervo, com o Arquivo em que está para a trilha de lá. */
export function enderecoDoDossie({ dossie, arquivo }: LocalizacaoDoDocumento): string {
  const id = dossie.item?.id ?? '';
  return arquivo.item ? `/documents?arquivo=${arquivo.item.id}&dossie=${id}` : `/documents?view=dossies&dossie=${id}`;
}
