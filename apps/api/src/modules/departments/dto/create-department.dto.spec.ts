import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDepartmentDto } from './create-department.dto';
import { UpdateDepartmentDto } from './update-department.dto';

async function validarCriacao(payload: object) {
  const dto = plainToInstance(CreateDepartmentDto, payload);
  const errors = await validate(dto);
  return { dto, errors };
}

describe('CreateDepartmentDto — sigla', () => {
  it('should require the sigla', async () => {
    const { errors } = await validarCriacao({ nome: 'Financeiro' });

    expect(errors.map((e) => e.property)).toContain('sigla');
  });

  it('should normalize the sigla to uppercase without surrounding spaces', async () => {
    const { dto, errors } = await validarCriacao({ nome: 'Financeiro', sigla: ' fin ' });

    expect(errors).toHaveLength(0);
    expect(dto.sigla).toBe('FIN');
  });

  it.each(['F', 'FI N', 'FIN-1', 'ABCDEFGHIJK'])('should reject the sigla %p', async (sigla) => {
    const { errors } = await validarCriacao({ nome: 'Financeiro', sigla });

    expect(errors.map((e) => e.property)).toContain('sigla');
  });
});

describe('UpdateDepartmentDto — sigla', () => {
  it('should accept an update without sigla', async () => {
    const errors = await validate(plainToInstance(UpdateDepartmentDto, { nome: 'Financeiro' }));

    expect(errors).toHaveLength(0);
  });

  it('should validate the sigla when present', async () => {
    const errors = await validate(plainToInstance(UpdateDepartmentDto, { sigla: 'F' }));

    expect(errors.map((e) => e.property)).toContain('sigla');
  });
});
