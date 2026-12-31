import { z } from 'zod';
import { SENHA_FORTE, SENHA_MIN } from '@ged/types';

export const SENHA_CURTA = `A senha deve ter pelo menos ${SENHA_MIN} caracteres`;

/** As mesmas regras da API (`SenhaNova`), com a confirmação. */
export const senhaNovaSchema = z
  .object({
    newPassword: z
      .string()
      .min(SENHA_MIN, SENHA_CURTA)
      .regex(
        SENHA_FORTE,
        'A senha deve conter pelo menos 1 letra maiúscula, 1 minúscula e 1 número',
      ),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'As senhas não coincidem',
    path: ['confirmPassword'],
  });

export type SenhaNovaFormData = z.infer<typeof senhaNovaSchema>;
