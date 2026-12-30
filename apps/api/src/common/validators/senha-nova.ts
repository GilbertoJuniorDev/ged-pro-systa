import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MinLength } from 'class-validator';

/** A regra de toda senha que a pessoa cria: no Convite e na recuperação. */
export const SenhaNova = (): PropertyDecorator =>
  applyDecorators(
    ApiProperty({
      description: 'Mínimo de 8 caracteres, com ao menos 1 maiúscula, 1 minúscula e 1 número',
      example: 'NovaS3nha!',
    }),
    IsString(),
    MinLength(8, { message: 'A senha deve ter ao menos 8 caracteres' }),
    Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
      message: 'A senha deve conter ao menos uma letra maiúscula, uma minúscula e um número',
    }),
  );
