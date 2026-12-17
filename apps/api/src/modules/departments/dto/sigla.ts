import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

// Sigla do departamento: 2 a 10 letras/dígitos, sempre em maiúsculas (entra no código
// dos Arquivos novos, "FIN-2026-001").
export const SIGLA_PATTERN = /^[A-Z0-9]{2,10}$/;

const normalizarSigla = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export function IsSiglaDepartamento(): PropertyDecorator {
  return applyDecorators(
    Transform(normalizarSigla),
    IsString({ message: 'Informe a sigla do departamento' }),
    Matches(SIGLA_PATTERN, {
      message: 'A sigla deve ter de 2 a 10 letras ou dígitos, sem espaços',
    }),
  );
}
