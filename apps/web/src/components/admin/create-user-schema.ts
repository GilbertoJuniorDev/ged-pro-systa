import { z } from 'zod';
import { ROLE } from '@ged/types';

const pessoaFisicaSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter ao menos 2 caracteres'),
  sobrenome: z.string().min(2, 'Sobrenome deve ter ao menos 2 caracteres'),
  cpf: z.string().regex(/^\d{11}$/, 'CPF deve ter exatamente 11 dígitos numéricos'),
  dataNascimento: z.string().min(1, 'Data de nascimento é obrigatória'),
  sexo: z.enum(['M', 'F', 'O'], { required_error: 'Selecione o sexo' }),
});

export const createUserSchema = z
  .object({
    email: z.string().email('E-mail inválido'),
    password: z.string().min(8, 'Senha deve ter ao menos 8 caracteres'),
    confirmPassword: z.string(),
    role: z.enum([ROLE.ADMIN, ROLE.VIEWER]),
    pessoaFisica: pessoaFisicaSchema,
    permissaoIds: z.array(z.string().uuid()),
    departamentoIds: z.array(z.string().uuid()),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas não coincidem',
    path: ['confirmPassword'],
  });

export type CreateUserFormData = z.infer<typeof createUserSchema>;
