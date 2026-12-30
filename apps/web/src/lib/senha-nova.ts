import { z } from 'zod';

/** As mesmas regras da API (`SenhaNova`), com a confirmação. */
export const senhaNovaSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'A senha deve ter pelo menos 8 caracteres')
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
        'A senha deve conter pelo menos 1 letra maiúscula, 1 minúscula e 1 número',
      ),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'As senhas não coincidem',
    path: ['confirmPassword'],
  });

export type SenhaNovaFormData = z.infer<typeof senhaNovaSchema>;
