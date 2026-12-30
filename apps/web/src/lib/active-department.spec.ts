import { chooseDepartment, needsDepartmentSelection, pathAfterDepartmentSwitch } from './active-department';

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const RH = { id: 'dept-rh', nome: 'Recursos Humanos' };

describe('chooseDepartment', () => {
  it.each([
    ['take the requested one', [FIN, RH], [RH.id, FIN.id], RH],
    ['fall back to the current one', [FIN, RH], ['dept-alheio', FIN.id], FIN],
    ['drop a choice that lost access', [FIN, RH], ['dept-antigo'], null],
    ['enter the only departamento', [FIN], [undefined], FIN],
    ['move to the only one left', [FIN], [RH.id], FIN],
    ['choose nothing when there is none', [], [FIN.id], null],
  ])('should %s', (_case, departamentos, ids, expected) => {
    expect(chooseDepartment(departamentos, ...ids)).toEqual(expected);
  });

  it('should take only what the session keeps', () => {
    const completo = { ...FIN, sigla: 'FIN', perfil: null, permissoes: ['VISUALIZAR'] };
    expect(chooseDepartment([completo], FIN.id)).toEqual(FIN);
  });
});

describe('needsDepartmentSelection', () => {
  const many = { departamentoAtivo: null, temDepartamentos: true };
  const none = { departamentoAtivo: null, temDepartamentos: false };
  const permissoesDaEmpresa = ['GERENCIAR_DEPARTAMENTOS'];

  it.each([
    ['who has a valid choice', { role: 'VIEWER', departamentoAtivo: FIN, temDepartamentos: true }, '/documents', false],
    ['ADMIN without a choice', { role: 'ADMIN', permissoesDaEmpresa, ...many }, '/', true],
    ['ADMIN without a choice, in Configurações', { role: 'ADMIN', permissoesDaEmpresa, ...many }, '/admin/users', true],
    ['the selection itself', { role: 'VIEWER', ...none }, '/selecionar-departamento', false],
    ['VIEWER without departments', { role: 'VIEWER', ...none }, '/sobre', true],
    ['ADMIN without departments, in a work screen', { role: 'ADMIN', permissoesDaEmpresa, ...none }, '/documents', true],
    ['ADMIN without departments, in Configurações', { role: 'ADMIN', permissoesDaEmpresa, ...none }, '/admin/departamentos', false],
    ['who only manages departamentos, in Configurações', { role: 'VIEWER', permissoesDaEmpresa, ...none }, '/admin/departamentos', false],
    ['who only manages departamentos, in a work screen', { role: 'VIEWER', permissoesDaEmpresa, ...none }, '/', true],
    ['who has a perfil da empresa that opens no screen', { role: 'VIEWER', permissoesDaEmpresa: ['ACESSAR_TODOS_DEPARTAMENTOS'], ...none }, '/configuracoes', true],
    ['who only reads the Auditoria', { role: 'VIEWER', permissoesDaEmpresa: ['CONSULTAR_AUDITORIA'], ...none }, '/admin/audit-logs', false],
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
