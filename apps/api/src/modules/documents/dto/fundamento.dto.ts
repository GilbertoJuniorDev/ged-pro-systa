import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { FUNDAMENTO, FUNDAMENTO_TEXTO_MAX } from '@ged/types';
import { emptyToUndefined } from '../../../common/transforms/empty-to-undefined';
import { SeVeio } from '../../../common/validators/se-veio';

// Os dois campos do Fundamento, ao Protocolar e ao alterar. Quando ele é obrigatório, e quando leva
// texto, depende do Nível de acesso: ver `fundamento.ts`.

export const CampoFundamento = (): PropertyDecorator =>
  applyDecorators(
    Transform(emptyToUndefined),
    SeVeio(),
    IsIn(Object.values(FUNDAMENTO), { message: 'Fundamento do Nível de acesso inválido' }),
  );

export const CampoFundamentoTexto = (): PropertyDecorator =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      emptyToUndefined({ value: typeof value === 'string' ? value.trim() : value }),
    ),
    SeVeio(),
    IsString({ message: 'O texto do Fundamento é inválido' }),
    MaxLength(FUNDAMENTO_TEXTO_MAX, {
      message: `O texto do Fundamento passa de ${FUNDAMENTO_TEXTO_MAX} caracteres`,
    }),
  );
