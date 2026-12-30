import { QueryFailedError } from 'typeorm';
import { campoPg, codigoPg } from './codigo-pg';

describe('O código do Postgres num erro', () => {
  const doDriver = Object.assign(new Error('pg'), { code: '23505', detail: 'Key (cpf)=(1) already exists.' });

  it('should read it from the driver error, wrapped by TypeORM or not', () => {
    for (const erro of [doDriver, new QueryFailedError('INSERT', [], doDriver)]) {
      expect(codigoPg(erro)).toBe('23505');
      expect(campoPg(erro, 'detail')).toBe('Key (cpf)=(1) already exists.');
    }
  });

  it('should find none in anything else', () => {
    for (const erro of [undefined, null, '23505', new Error('outro'), { code: 23505 }]) {
      expect(codigoPg(erro)).toBeUndefined();
    }
  });
});
