import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MinLength } from 'class-validator';
import { SENHA_FORTE, SENHA_MIN } from '@ged/types';

/** A regra de toda senha que a pessoa cria: no Convite e na recuperação. */
export const SenhaNova = (): PropertyDecorator =>
  applyDecorators(
    ApiProperty({
      description: `Mínimo de ${SENHA_MIN} caracteres, com ao menos 1 maiúscula, 1 minúscula e 1 número`,
      example: 'NovaS3nha!',
    }),
    IsString(),
    MinLength(SENHA_MIN, { message: `A senha deve ter ao menos ${SENHA_MIN} caracteres` }),
    Matches(SENHA_FORTE, {
      message: 'A senha deve conter ao menos uma letra maiúscula, uma minúscula e um número',
    }),
  );
