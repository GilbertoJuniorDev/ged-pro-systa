import { SetMetadata } from '@nestjs/common';
import { MODO_USO } from '@ged/database';
import type { ModoUso } from '@ged/database';

export const MODOS_USO_KEY = 'modosUso';

/**
 * Restringe um controller ou rota aos Modos de uso informados. Fora deles o
 * `ModoUsoGuard` (global) responde 403. A marcação na rota prevalece sobre a do controller.
 */
export const ExigeModoUso = (...modos: ModoUso[]) => SetMetadata(MODOS_USO_KEY, modos);

/** Controller/rota exclusivo do GED — recusado no RED. */
export const SomenteGed = () => ExigeModoUso(MODO_USO.GED);
