import { IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';

// Do que passa por `@ExigeDepartamento`, que o confere: aqui só a forma.
export class NoDepartamentoDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.toLowerCase() : value))
  @IsUUID()
  readonly departamentoId!: string;
}
