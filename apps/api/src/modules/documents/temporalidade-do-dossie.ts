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
