import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { SenhaNova } from '../../../common/validators/senha-nova';

export class CodigoDoConviteDto {
  // Sem exigir o formato: um código estragado na cópia é um link inválido como outro qualquer.
  @ApiProperty({ description: 'Código do link recebido por e-mail' })
  @IsString()
  @MaxLength(200)
  readonly codigo!: string;
}

export class AceitarConviteDto extends CodigoDoConviteDto {
  @SenhaNova()
  readonly senha!: string;
}
