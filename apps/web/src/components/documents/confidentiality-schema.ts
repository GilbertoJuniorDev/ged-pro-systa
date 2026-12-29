import { z } from 'zod';
import { NIVEL_ACESSO } from '@/types';
import { departamentosAdicionaisSchema } from '@/lib/departamentos-adicionais';

// Compartilhado entre UploadDocumentForm e EditConfidentialityDialog — espelha a
// regra do backend (ApplyDocumentConfidentialityUseCase): documentos Sigilosos
// exigem ao menos um usuário com acesso.
export const confidentialitySchema = z
  .object({
    nivelAcesso: z.enum(
      [NIVEL_ACESSO.PUBLICO, NIVEL_ACESSO.RESTRITO, NIVEL_ACESSO.SIGILOSO],
      { required_error: 'Selecione o nível de acesso' },
    ),
    departamentosAdicionais: departamentosAdicionaisSchema,
    accessUserIds: z.array(z.string().uuid()),
    exigeCadastro: z.boolean(),
    destaque: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.nivelAcesso === NIVEL_ACESSO.SIGILOSO && val.accessUserIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['accessUserIds'],
        message: 'Selecione ao menos um usuário com acesso',
      });
    }
  });
