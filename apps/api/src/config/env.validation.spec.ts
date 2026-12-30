import { validate } from './env.validation';

const BASE_ENV: Record<string, unknown> = {
  DATABASE_URL: 'postgresql://ged:ged@localhost:5432/ged',
  JWT_SECRET: 'x'.repeat(32),
  JWT_REFRESH_SECRET: 'y'.repeat(32),
  MAIL_HOST: 'localhost',
  S3_BUCKET: 'ged-conteudos',
  S3_REGION: 'us-east-1',
};

describe('validate (env)', () => {
  it('should take the empty initial Super Admin of the Docker Compose files as not given', () => {
    const lidas = validate({ ...BASE_ENV, SEED_ADMIN_EMAIL: '', SEED_ADMIN_PASSWORD: '' });
    expect([lidas.SEED_ADMIN_EMAIL, lidas.SEED_ADMIN_PASSWORD]).toEqual([undefined, undefined]);
    expect(() => validate({ ...BASE_ENV, SEED_ADMIN_PASSWORD: 'curta' })).toThrow('SEED_ADMIN_PASSWORD');
  });

  describe('S3_FORCE_PATH_STYLE', () => {
    it('should default to false when the variable is absent', () => {
      expect(validate(BASE_ENV).S3_FORCE_PATH_STYLE).toBe(false);
    });

    it('should default to false when the variable is an empty string', () => {
      expect(validate({ ...BASE_ENV, S3_FORCE_PATH_STYLE: '' }).S3_FORCE_PATH_STYLE).toBe(false);
    });

    it('should parse true when the variable is "true"', () => {
      expect(validate({ ...BASE_ENV, S3_FORCE_PATH_STYLE: 'true' }).S3_FORCE_PATH_STYLE).toBe(true);
    });

    it('should parse false when the variable is "false"', () => {
      expect(validate({ ...BASE_ENV, S3_FORCE_PATH_STYLE: 'false' }).S3_FORCE_PATH_STYLE).toBe(
        false,
      );
    });

    it.each(['TRUE', '1', 'yes', 'tru'])(
      'should fail with a PT-BR message when the variable is "%s"',
      (value) => {
        expect(() => validate({ ...BASE_ENV, S3_FORCE_PATH_STYLE: value })).toThrow(
          /S3_FORCE_PATH_STYLE deve ser 'true' ou 'false'/,
        );
      },
    );
  });

  describe('TRUST_PROXY', () => {
    it.each([
      ['absent', {}],
      ['an empty string', { TRUST_PROXY: '' }],
    ])('should trust no proxy when the variable is %s', (_caso, env) => {
      expect(validate({ ...BASE_ENV, ...env }).TRUST_PROXY).toBe(0);
    });

    it.each([
      ['0', 0],
      ['1', 1],
      ['2', 2],
    ])('should parse the number of proxies when the variable is "%s"', (value, esperado) => {
      expect(validate({ ...BASE_ENV, TRUST_PROXY: value }).TRUST_PROXY).toBe(esperado);
    });

    it.each(['true', 'false', 'um', '-1', '1.5', ' ', '0x1', '1e1', '10.0.0.0/8'])(
      'should fail with a PT-BR message when the variable is "%s"',
      (value) => {
        expect(() => validate({ ...BASE_ENV, TRUST_PROXY: value })).toThrow(
          /TRUST_PROXY deve ser um número inteiro maior ou igual a 0/,
        );
      },
    );
  });
});
