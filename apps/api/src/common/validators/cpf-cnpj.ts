import { BadRequestException } from '@nestjs/common';
import { ValidateBy, type ValidationOptions } from 'class-validator';
import { isValidCnpj, isValidCpf } from '@ged/utils';

// Documento do Interessado: CPF (11 dígitos) ou CNPJ (14), guardado só com dígitos.

// Transform para o DTO: aceita com ou sem máscara ('529.982.247-25'); vazio = não informado.
export const somenteDigitos = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  if (value.trim() === '') return undefined;
  return value.replace(/\D/g, '');
};

// Para campos que aceitam limpar com null: string vazia também limpa.
export const emptyToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
};

// CPF de uma pessoa, opcional: só os dígitos; vazio = sem CPF, tanto ao cadastrar como ao editar.
export const cpfOuNulo = ({ value }: { value: unknown }): unknown =>
  emptyToNull({ value }) === null ? null : somenteDigitos({ value });

export function cpfOuCnpjValido(valor: string): boolean {
  if (!/^\d+$/.test(valor)) return false;
  return isValidCpf(valor) || isValidCnpj(valor);
}

// O CPF/CNPJ identifica um Interessado: sem o nome ele não diz a quem pertence.
export function assertInteressadoComNome(
  nome: string | null | undefined,
  documento: string | null | undefined,
): void {
  if (documento && !nome) {
    throw new BadRequestException('Informe o nome do Interessado junto com o CPF/CNPJ');
  }
}

export function IsCpf(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isCpf',
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isValidCpf(value),
        defaultMessage: () => 'CPF inválido',
      },
    },
    options,
  );
}

export function IsCpfOuCnpj(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isCpfOuCnpj',
      validator: {
        validate: (value: unknown) => typeof value === 'string' && cpfOuCnpjValido(value),
        defaultMessage: () => 'CPF/CNPJ do Interessado inválido',
      },
    },
    options,
  );
}
