import { StreamableFile } from '@nestjs/common';
import type { PdfPronto } from './atos/atos.service';

/** O nome só tem letras sem acento, números e hífens: não precisa de escape no cabeçalho. */
export const entregarPdf = ({ nome, conteudo }: PdfPronto): StreamableFile =>
  new StreamableFile(conteudo, { type: 'application/pdf', disposition: `attachment; filename="${nome}"`, length: conteudo.length });
