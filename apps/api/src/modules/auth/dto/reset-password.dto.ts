import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { SenhaNova } from '../../../common/validators/senha-nova';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token recebido no e-mail (64 chars hex)' })
  @IsString()
  @MinLength(64)
  readonly token!: string;

  @SenhaNova()
  readonly newPassword!: string;
}
