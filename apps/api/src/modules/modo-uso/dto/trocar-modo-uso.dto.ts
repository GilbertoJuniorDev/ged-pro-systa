import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { MODO_USO } from '@ged/database';
import type { ModoUso } from '@ged/database';
import type { TrocarModoUsoInput } from '@ged/types';

export class TrocarModoUsoDto implements TrocarModoUsoInput {
  @ApiProperty({ enum: Object.values(MODO_USO), description: 'Modo de uso de destino' })
  @IsIn(Object.values(MODO_USO), { message: 'Modo de uso deve ser RED ou GED' })
  readonly modoUso!: ModoUso;
}
