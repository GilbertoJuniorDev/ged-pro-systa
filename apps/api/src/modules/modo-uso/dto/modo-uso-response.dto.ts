import type { ModoUso } from '@ged/database';
import type { ModoUsoDto } from '@ged/types';

export class ModoUsoResponseDto implements ModoUsoDto {
  readonly modoUso!: ModoUso;
  readonly modoAlteradoEm!: string | null;

  constructor(partial: { modoUso: ModoUso; modoAlteradoEm: Date | null }) {
    this.modoUso = partial.modoUso;
    this.modoAlteradoEm = partial.modoAlteradoEm?.toISOString() ?? null;
  }
}
