import { DEPARTMENT_COLORS, DEPARTMENT_ICONS } from '@ged/types';
import { z } from 'zod';

// Sigla do departamento: 2 a 10 letras/dígitos, sempre em maiúsculas. Entra no código dos
// Arquivos novos ("FIN-2026-001"); mesma regra validada pela API.
export const siglaSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, 'Use de 2 a 10 letras ou dígitos, sem espaços');

/** Campos do cadastro, comuns a criar e editar. */
export const departamentoSchema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  sigla: siglaSchema,
  descricao: z.string().max(255, 'Máximo 255 caracteres'),
  // `null` = neutro.
  icone: z.enum(DEPARTMENT_ICONS).nullable(),
  cor: z.enum(DEPARTMENT_COLORS).nullable(),
  // `null` = sem Responsável.
  responsavelId: z.string().nullable(),
});

export type DepartamentoFormData = z.infer<typeof departamentoSchema>;
