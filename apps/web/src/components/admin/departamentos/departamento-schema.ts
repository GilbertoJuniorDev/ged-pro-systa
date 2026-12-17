import { z } from 'zod';

// Sigla do departamento: 2 a 10 letras/dígitos, sempre em maiúsculas. Entra no código dos
// Arquivos novos ("FIN-2026-001"); mesma regra validada pela API.
export const siglaSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, 'Use de 2 a 10 letras ou dígitos, sem espaços');
