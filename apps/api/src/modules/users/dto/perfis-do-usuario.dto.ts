import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import type { PerfisDoUsuarioInput } from '@ged/types';

export class PerfilNoDepartamentoDto {
  @IsUUID()
  readonly departamentoId!: string;

  @IsUUID()
  readonly perfilId!: string;
}

export class PerfisDoUsuarioDto implements PerfisDoUsuarioInput {
  // Nulo = nenhum.
  @IsOptional()
  @IsUUID()
  readonly perfilEmpresaId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayUnique((item: PerfilNoDepartamentoDto) => item?.departamentoId, {
    message: 'Cada departamento recebe um só perfil',
  })
  @ValidateNested({ each: true })
  @Type(() => PerfilNoDepartamentoDto)
  readonly departamentos?: PerfilNoDepartamentoDto[];
}
