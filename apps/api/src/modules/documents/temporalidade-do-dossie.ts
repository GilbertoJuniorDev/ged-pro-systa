import { ConflictException } from '@nestjs/common';
import { DOSSIE_STATUS } from '@ged/database';
import type { Dossie } from '@ged/database';
import type { ClassesService } from '../classes/classes.service';

// Versão de Temporalidade que um Documento recebe ao entrar num Dossiê: a fixada no Dossiê
// ou, enquanto não houver (fixada no encerramento), a vigente da Classe do Dossiê.
export async function temporalidadeDoDossie(
  dossie: Pick<Dossie, 'classeId' | 'temporalidadeId'>,
  classesService: Pick<ClassesService, 'temporalidadeVigente'>,
): Promise<string | null> {
  if (dossie.temporalidadeId !== null) {
    return dossie.temporalidadeId;
  }
  return dossie.classeId === null ? null : classesService.temporalidadeVigente(dossie.classeId);
}

// A versão de Temporalidade é fixada no encerramento do Dossiê: Documento que entrasse
// depois ficaria fora dessa fixação. Reabrir o Dossiê volta a aceitar documentos.
export function assertDossieRecebeDocumentos(dossie: Pick<Dossie, 'status'>): void {
  if (dossie.status === DOSSIE_STATUS.ENCERRADO) {
    throw new ConflictException('Dossiê encerrado não recebe documentos: reabra o Dossiê antes');
  }
}
