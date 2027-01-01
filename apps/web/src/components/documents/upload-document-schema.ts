import { z } from 'zod';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { NIVEL_ACESSO } from '@/types';
import { confidentialitySchema } from '@/components/documents/confidentiality-schema';
import { refinarFundamento, SEM_FUNDAMENTO } from '@/components/documents/fundamento';
import { protocoloSchema } from '@/components/documents/protocolo-schema';

export const nomeSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome')
  .min(2, 'Mínimo 2 caracteres')
  .max(200, 'Máximo 200 caracteres');

interface Regras {
  readonly isGed: boolean;
  /** Com mais de um documento, cada um tem o próprio nome, e o do formulário não conta. */
  readonly varios: boolean;
}

export function esquemaDoProtocolo({ isGed, varios }: Regras) {
  return z
    .object({
      nome: varios ? z.string() : nomeSchema,
      descricao: z.string().max(1000, 'Máximo 1000 caracteres'),
      validade: z.string(),
      /** Documento sem Dossiê: só então a Classe é dele. */
      avulso: z.boolean(),
      /** Só filtra os Dossiês; o documento guarda o Dossiê. */
      arquivoId: z.string(),
      dossieId: z.string(),
      classeId: z.string(),
      confidentiality: confidentialitySchema.superRefine((val, ctx) => refinarFundamento(val, ctx)),
      protocolo: protocoloSchema,
    })
    .superRefine((val, ctx) => {
      if (!val.avulso && !val.dossieId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dossieId'],
          message: 'Escolha o Dossiê ou marque documento avulso',
        });
      }
      // No GED o documento avulso precisa de Classe; em Dossiê vale a Classe do Dossiê.
      if (isGed && val.avulso && !val.classeId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['classeId'],
          message: 'No modo GED, o documento avulso precisa de uma Classe',
        });
      }
    });
}

export type UploadDocumentFormData = z.input<ReturnType<typeof esquemaDoProtocolo>>;

/** Tipo documental e origem começam vazios: a pessoa tem de escolhê-los. */
export function valoresIniciais() {
  return {
    nome: '',
    descricao: '',
    validade: '',
    avulso: false,
    arquivoId: '',
    dossieId: '',
    classeId: '',
    confidentiality: {
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      ...SEM_FUNDAMENTO,
      departamentosAdicionais: [],
      accessUserIds: [],
      exigeCadastro: false,
      destaque: false,
    },
    protocolo: { dataDocumento: hojeNoFusoDaInstancia(), interessadoNome: '', interessadoDocumento: '' },
  };
}
