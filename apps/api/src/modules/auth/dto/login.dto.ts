import { IsBoolean, IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { SENHA_MIN } from '@ged/types';

export class LoginDto {
  @ApiProperty({ example: 'admin@ged.local' })
  @IsEmail()
  readonly email!: string;

  @ApiProperty({ example: 'senha-super-secreta' })
  @IsString()
  @MinLength(SENHA_MIN)
  readonly password!: string;

  @ApiProperty({ example: false, required: false })
  @IsOptional()
  @IsBoolean()
  readonly rememberMe?: boolean;
}
