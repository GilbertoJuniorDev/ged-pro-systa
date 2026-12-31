import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsObject, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { TIPO_DE_ACESSO, type DepartamentoAdicionalInput, type TipoDeAcesso } from '@ged/types';

export class DepartamentoAdicionalPedidoDto implements DepartamentoAdicionalInput {
  @IsUUID('all')
  readonly departamentoId!: string;

  // Sem ele, o que já está liberado fica como está, e um novo entra em Leitura.
  @IsOptional()
  @IsIn(Object.values(TIPO_DE_ACESSO))
  readonly tipo?: TipoDeAcesso;
}

/** Os departamentos adicionais de um pedido, de Arquivo ou de Documento. */
export const DepartamentosAdicionais = (): PropertyDecorator =>
  applyDecorators(
    IsOptional(),
    IsArray(),
    // `ValidateNested` sozinho aceita uma lista vazia no lugar de um item.
    IsObject({ each: true }),
    ValidateNested({ each: true }),
    Type(() => DepartamentoAdicionalPedidoDto),
  );
