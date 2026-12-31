import { z } from 'zod';
import { NIVEL_ACESSO } from '@/types';
import { departamentosAdicionaisSchema } from '@/lib/departamentos-adicionais';
import { fundamentoSchema } from './fundamento';

// Compartilhado entre UploadDocumentForm e EditConfidentialityDialog. Se um Sigiloso pode ficar sem
// ninguém liberado é a API que diz: depende de quem o salva já o abrir pelo perfil. Cada um confere o
// Fundamento com `refinarFundamento`.
export const confidentialitySchema = z.object({
  nivelAcesso: z.enum(
    [NIVEL_ACESSO.PUBLICO, NIVEL_ACESSO.RESTRITO, NIVEL_ACESSO.SIGILOSO],
    { required_error: 'Selecione o nível de acesso' },
  ),
  ...fundamentoSchema,
  departamentosAdicionais: departamentosAdicionaisSchema,
  accessUserIds: z.array(z.string().uuid()),
  exigeCadastro: z.boolean(),
  destaque: z.boolean(),
});
