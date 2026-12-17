import { z } from 'zod';
import { ORIGEM_DOCUMENTO } from '@/types';
import { refinarInteressado } from './interessado-fields';

// Campos do Protocolar informados pelo usuário — espelha CreateDocumentDto da API
// (Tipo documental e origem obrigatórios; CPF/CNPJ do Interessado exige o nome).
export const protocoloSchema = z
  .object({
    dataDocumento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data do documento'),
    tipoDocumentalId: z
      .string({ required_error: 'Selecione o Tipo documental' })
      .min(1, 'Selecione o Tipo documental'),
    origem: z.enum([ORIGEM_DOCUMENTO.NATO_DIGITAL, ORIGEM_DOCUMENTO.DIGITALIZADO], {
      errorMap: () => ({ message: 'Selecione a origem' }),
    }),
    interessadoNome: z.string().max(200, 'Máximo 200 caracteres'),
    interessadoDocumento: z.string(),
  })
  .superRefine(refinarInteressado);

export type ProtocoloValue = z.input<typeof protocoloSchema>;

