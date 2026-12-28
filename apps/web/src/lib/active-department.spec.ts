import {
  findActiveDepartment,
  needsDepartmentSelection,
  pathAfterDepartmentSwitch,
  resolveSelection,
} from './active-department';

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

describe('findActiveDepartment', () => {
  it('should return the selected department while the user has access to it', () => {
    expect(findActiveDepartment({ departamentos: [FIN, RH], selectedDepartmentId: RH.id })).toBe(RH);
  });

  it.each([
    ['was inactivated or unlinked', { departamentos: [FIN], selectedDepartmentId: RH.id }],
    ['was never chosen', { departamentos: [FIN, RH], selectedDepartmentId: null }],
    ['comes from a session without departments', { selectedDepartmentId: RH.id }],
  ])('should return null when the department %s', (_case, session) => {
    expect(findActiveDepartment(session)).toBeNull();
  });
});

describe('resolveSelection', () => {
  it.each([
    ['keep a valid choice', [FIN, RH], RH.id, RH.id],
    ['drop a choice that lost access', [FIN, RH], 'dept-antigo', null],
    ['enter the only department', [FIN], undefined, FIN.id],
    ['move to the only one left', [FIN], RH.id, FIN.id],
    ['choose nothing when there is none', [], FIN.id, null],
  ])('should %s', (_case, departamentos, selectedDepartmentId, expected) => {
    expect(resolveSelection({ departamentos, selectedDepartmentId })).toBe(expected);
  });
});

describe('needsDepartmentSelection', () => {
  const many = { departamentos: [FIN, RH], selectedDepartmentId: null };
  const none = { departamentos: [], selectedDepartmentId: null };
  const permissoesDaEmpresa = ['GERENCIAR_DEPARTAMENTOS'];

  it.each([
    ['USER with a valid choice', { role: 'VIEWER', ...many, selectedDepartmentId: FIN.id }, '/documents', false],
    ['ADMIN without a choice (old admin view)', { role: 'ADMIN', ...many }, '/', true],
    ['ADMIN without a choice, in Configurações', { role: 'ADMIN', ...many }, '/admin/users', true],
    ['the selection itself', { role: 'VIEWER', ...none }, '/selecionar-departamento', false],
    ['VIEWER without departments', { role: 'VIEWER', ...none }, '/sobre', true],
    ['ADMIN without departments, in a work screen', { role: 'ADMIN', permissoesDaEmpresa, ...none }, '/documents', true],
    ['ADMIN without departments, in Configurações', { role: 'ADMIN', permissoesDaEmpresa, ...none }, '/admin/departamentos', false],
    ['who only manages departamentos, in Configurações', { role: 'VIEWER', permissoesDaEmpresa, ...none }, '/admin/departamentos', false],
    ['who only manages departamentos, in a work screen', { role: 'VIEWER', permissoesDaEmpresa, ...none }, '/', true],
    ['who has a perfil da empresa that opens no screen', { role: 'VIEWER', permissoesDaEmpresa: ['CONSULTAR_AUDITORIA'], ...none }, '/configuracoes', true],
    ['SUPER_ADMIN without departments, in Sobre', { role: 'SUPER_ADMIN', ...none }, '/sobre', false],
    ['a path that only looks like Configurações', { role: 'ADMIN', permissoesDaEmpresa, ...none }, '/administrar', true],
  ])('%s', (_case, session, pathname, expected) => {
    expect(needsDepartmentSelection(session, pathname)).toBe(expected);
  });
});

describe('pathAfterDepartmentSwitch', () => {
  const documento = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

  it.each([
    ['/documents?view=documentos&page=3&classe=c1&q=nota&depto=d1', '/documents?view=documentos'],
    ['/documents?view=avulsos&avulsos=dossies&page=2', '/documents?view=avulsos&avulsos=dossies'],
    ['/documents?arquivo=a1&dossie=d1', '/documents'],
    [`/documents/${documento}`, '/documents'],
    ['/documents/arquivos?status=ABERTO&page=2', '/documents/arquivos'],
    ['/documents/lixeira', '/documents/lixeira'],
    ['/documents/upload', '/documents/upload'],
    ['/', '/'],
    ['/admin/users?pagina=2', '/admin/users?pagina=2'],
  ])('should take %s to %s', (from, to) => {
    const { pathname, searchParams } = new URL(from, 'http://ged.local');
    expect(pathAfterDepartmentSwitch(pathname, searchParams)).toBe(to);
  });
});
