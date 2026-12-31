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
    ['who has a valid choice', { departamentoAtivo: FIN, temDepartamentos: true }, '/documents', false],
    ['an Administrador without a choice', { permissoesDaEmpresa, ...many }, '/', true],
    ['an Administrador without a choice, in Configurações', { permissoesDaEmpresa, ...many }, '/admin/users', true],
    ['the selection itself', { ...none }, '/selecionar-departamento', false],
    ['a common user without departments', { ...none }, '/sobre', true],
    ['an Administrador without departments, in a work screen', { permissoesDaEmpresa, ...none }, '/documents', true],
    ['an Administrador without departments, in Configurações', { permissoesDaEmpresa, ...none }, '/admin/departamentos', false],
    ['who only manages departamentos, in Configurações', { permissoesDaEmpresa, ...none }, '/admin/departamentos', false],
    ['who only manages departamentos, in a work screen', { permissoesDaEmpresa, ...none }, '/', true],
    ['who has a perfil da empresa that opens no screen', { permissoesDaEmpresa: ['ACESSAR_TODOS_DEPARTAMENTOS'], ...none }, '/configuracoes', true],
    ['who only reads the Auditoria', { permissoesDaEmpresa: ['CONSULTAR_AUDITORIA'], ...none }, '/admin/audit-logs', false],
    ['the Super Admin without departments, in Sobre', { superAdmin: true, ...none }, '/sobre', false],
    ['a path that only looks like Configurações', { permissoesDaEmpresa, ...none }, '/administrar', true],
  ])('%s', (_case, session, pathname, expected) => {
    expect(needsDepartmentSelection(session, pathname, new URLSearchParams())).toBe(expected);
  });
});

describe('needsDepartmentSelection, without a departamento to work in', () => {
  const documento = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const soInativo = { departamentoAtivo: null, temDepartamentos: false, veDepartamentoInativo: true };
  const semPerfil = { ...soInativo, veDepartamentoInativo: false };

  it.each([
    ['open a Documento by link', soInativo, `/documents/${documento}`, false],
    ['open a Dossiê by link', soInativo, '/documents?dossie=d1', false],
    ['open an Arquivo by link', soInativo, '/documents?arquivo=a1&page=2', false],
    ['not open a list', soInativo, '/documents?view=dossies', true],
    ['not open the Acervo with an empty item', soInativo, '/documents?dossie=', true],
    ['not open the other screens under Documentos', soInativo, '/documents/upload?dossie=d1', true],
    ['not open the Dashboard', soInativo, '/?dossie=d1', true],
    ['choose first when there is one to work in', { ...soInativo, temDepartamentos: true }, `/documents/${documento}`, true],
    ['open a Documento by link without any perfil, for the API to decide', semPerfil, `/documents/${documento}`, false],
    ['not open a Dossiê without any perfil', semPerfil, '/documents?dossie=d1', true],
    ['not open an Arquivo without any perfil', semPerfil, '/documents?arquivo=a1', true],
    ['not open the Lixeira without any perfil', semPerfil, '/documents/lixeira', true],
  ])('should %s', (_caso, session, path, expected) => {
    const { pathname, searchParams } = new URL(path, 'http://ged.local');
    expect(needsDepartmentSelection(session, pathname, searchParams)).toBe(expected);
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
