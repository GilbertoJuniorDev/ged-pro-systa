import { ValidateIf } from 'class-validator';

/** Pode faltar no pedido, mas não vir nulo, como `@IsOptional()` deixaria. */
export const SeVeio = (): PropertyDecorator => ValidateIf((_dto, valor) => valor !== undefined);
