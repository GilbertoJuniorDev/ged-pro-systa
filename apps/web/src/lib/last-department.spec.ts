import { rememberDepartment, rememberedDepartmentOf, rememberedDepartments } from './last-department';

/** O que o login manda e a sessão lê. */
const ultimoDe = (userId: string) => rememberedDepartmentOf(rememberedDepartments(), userId);

beforeEach(() => window.localStorage.clear());

describe('último departamento do dispositivo', () => {
  it('should remember the last one of each user', () => {
    rememberDepartment('maria', 'dept-fin');
    rememberDepartment('joao', 'dept-rh');
    rememberDepartment('maria', 'dept-jur');

    expect(ultimoDe('maria')).toBe('dept-jur');
    expect(ultimoDe('joao')).toBe('dept-rh');
    expect(ultimoDe('ana')).toBeUndefined();
  });

  it('should forget who has not used the device for longest, so that it never grows without limit', () => {
    rememberDepartment('antigo', 'dept-fin');
    for (let n = 0; n < 49; n += 1) rememberDepartment(`u${n}`, 'dept-rh');
    expect(ultimoDe('antigo')).toBe('dept-fin');

    rememberDepartment('u49', 'dept-rh');
    expect(ultimoDe('antigo')).toBeUndefined();
    expect(ultimoDe('u0')).toBe('dept-rh');
  });

  it.each([undefined, null, 7, '', 'não é JSON', '{"maria":"dept-fin"}', '[null,["maria"],["maria",3],"maria"]'])(
    'should ignore a corrupted value: %p',
    (raw) => {
      expect(rememberedDepartmentOf(raw, 'maria')).toBeUndefined();
    },
  );

  it('should not break when the browser blocks the storage', () => {
    const bloqueado = () => {
      throw new Error('bloqueado');
    };
    const ler = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(bloqueado);
    const gravar = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(bloqueado);

    expect(() => rememberDepartment('maria', 'dept-fin')).not.toThrow();
    expect(ultimoDe('maria')).toBeUndefined();
    ler.mockRestore();
    gravar.mockRestore();
  });
});
