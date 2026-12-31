import { z } from 'zod';
import { NOME_PESSOA_MAX } from '@ged/types';
import { isValidCpf } from '@ged/utils';
import { NOME_LONGO_DEMAIS } from './nome-da-pessoa';
import { perfisEscolhidosSchema } from './perfis-do-usuario/perfis-escolhidos';

const pessoaFisicaSchema = z.object({
  nome: z.string().min(2, 'Nome deve ter ao menos 2 caracteres'),
  sobrenome: z.string().min(2, 'Sobrenome deve ter ao menos 2 caracteres'),
  // Opcional: vazio = sem CPF.
  cpf: z
    .string()
    .regex(/^(\d{11})?$/, 'CPF deve ter exatamente 11 dígitos numéricos')
    .refine((cpf) => !/^\d{11}$/.test(cpf) || isValidCpf(cpf), 'CPF inválido'),
});

export const createUserSchema = z.object({
  email: z.string().email('E-mail inválido'),
  // A conta guarda o nome completo, e é ele que tem o limite.
  pessoaFisica: pessoaFisicaSchema.superRefine(({ nome, sobrenome }, ctx) => {
    if (`${nome} ${sobrenome}`.length <= NOME_PESSOA_MAX) return;
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sobrenome'], message: NOME_LONGO_DEMAIS });
  }),
  perfis: perfisEscolhidosSchema,
});

export type CreateUserFormData = z.infer<typeof createUserSchema>;
