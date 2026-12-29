import { z } from 'zod';
import { NIVEL_ACESSO, SUPORTE_ARQUIVO, type ArquivoDto } from '@/types';
import { adicionaisParaEnviar, departamentosAdicionaisSchema } from '@/lib/departamentos-adicionais';

// Os ids vêm das opções de cada campo, e a API os confere. Vazio = sem local ou sem responsável.
export const arquivoSchema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres'),
  responsavelId: z.string(),
  dataAbertura: z.string(),
  departamentosAdicionais: departamentosAdicionaisSchema,
  nivelAcesso: z.nativeEnum(NIVEL_ACESSO).optional(),
  suporte: z.nativeEnum(SUPORTE_ARQUIVO),
  enderecamentoId: z.string(),
});

export type ArquivoFormData = z.infer<typeof arquivoSchema>;

export type LocalSalvo = Pick<ArquivoDto, 'suporte' | 'enderecamentoId'>;

/**
 * O local a gravar. No suporte digital o campo fica oculto e nada escolhido nele é gravado; só o
 * local que um Arquivo digital já tinha continua, para não sumir sem que a pessoa o veja.
 */
export function localParaGravar(
  { suporte, enderecamentoId }: Pick<ArquivoFormData, 'suporte' | 'enderecamentoId'>,
  salvo?: LocalSalvo,
): string | null {
  if (enderecamentoId === '') return null;
  if (suporte !== SUPORTE_ARQUIVO.DIGITAL) return enderecamentoId;
  const jaEraAssim = salvo?.suporte === SUPORTE_ARQUIVO.DIGITAL && salvo.enderecamentoId === enderecamentoId;
  return jaEraAssim ? enderecamentoId : null;
}

/** Os campos que vão iguais na criação e na edição. */
export function arquivoPayload(data: ArquivoFormData, salvo?: LocalSalvo) {
  return {
    nome: data.nome,
    descricao: data.descricao || null,
    enderecamentoId: localParaGravar(data, salvo),
    suporte: data.suporte,
    ...(data.dataAbertura ? { dataAbertura: data.dataAbertura } : {}),
    departamentosAdicionais: adicionaisParaEnviar(data.departamentosAdicionais),
    nivelAcesso: data.nivelAcesso,
  };
}
