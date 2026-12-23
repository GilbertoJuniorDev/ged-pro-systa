import { applyDecorators } from '@nestjs/common';
import { DEPARTMENT_COLORS, DEPARTMENT_ICONS } from '@ged/types';
import { IsIn, IsOptional } from 'class-validator';

/** Um ícone da lista fechada; ausente ou `null` = neutro. */
export function IsIconeDepartamento(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsIn(DEPARTMENT_ICONS, { message: 'Escolha um dos ícones disponíveis' }),
  );
}

/** Uma cor da lista fechada; ausente ou `null` = neutra. */
export function IsCorDepartamento(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsIn(DEPARTMENT_COLORS, { message: 'Escolha uma das cores disponíveis' }),
  );
}
