import { z } from 'zod';
import { confidentialitySchema } from '@/components/documents/confidentiality-schema';
import { protocoloSchema } from '@/components/documents/protocolo-schema';

export const baseSchema = z
  .object({
    nome: z
      .string()
      .max(200, 'Máximo 200 caracteres')
      .refine((v) => v === '' || v.length >= 2, 'Mínimo 2 caracteres')
      .optional()
      .or(z.literal('')),
    descricao: z.string().max(1000, 'Máximo 1000 caracteres').optional().or(z.literal('')),
    validade: z.string().optional().or(z.literal('')),
    departamentoId: z.string().optional().or(z.literal('')),
    classeId: z.string().optional().or(z.literal('')),
    dossieId: z.string().optional().or(z.literal('')),
    confidentiality: confidentialitySchema,
    protocolo: protocoloSchema,
  })
  .superRefine((val, ctx) => {
    if (val.classeId && !val.departamentoId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['departamentoId'],
        message: 'Selecione o departamento da Classe',
      });
    }
  });

// No GED o documento avulso precisa de Classe; em Dossiê vale a Classe do Dossiê.
export const gedSchema = baseSchema.superRefine((val, ctx) => {
  if (!val.classeId && !val.dossieId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['classeId'],
      message: 'No modo GED, o documento avulso precisa de uma Classe',
    });
  }
});

export type UploadDocumentFormData = z.infer<typeof baseSchema>;
