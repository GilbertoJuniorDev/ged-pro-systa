import { z } from 'zod';
import { NIVEL_ACESSO } from '@/types';
import { interessadoSchema } from './interessado-fields';

// Os ids vêm das opções de cada campo, e a API os confere. Vazio = avulso ou sem Classe.
export const dossieSchema = z.object({
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres'),
  arquivoId: z.string(),
  classeId: z.string(),
  nivelAcesso: z.nativeEnum(NIVEL_ACESSO).optional(),
  interessado: interessadoSchema,
});

// No GED a classificação de um novo Dossiê é obrigatória; no RED a Classe é só uma categoria.
export const novoDossieGedSchema = dossieSchema.refine((val) => val.classeId !== '', {
  path: ['classeId'],
  message: 'No modo GED, o Dossiê precisa de uma Classe',
});

export type DossieFormData = z.infer<typeof dossieSchema>;
