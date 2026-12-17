import {
  accessScopeSqlFragment,
  escopoDeEscritaSqlFragment,
  podeAlterarDocumento,
} from './access-scope';

describe('accessScopeSqlFragment', () => {
  it('includes the "documento não classificado" branch (departamento_id IS NULL + criado_por)', () => {
    const fragment = accessScopeSqlFragment();

    expect(fragment).toContain('document.departamento_id IS NULL');
    expect(fragment).toContain('document.criado_por = :userId');
  });

  it('substitutes a custom alias in every branch, including the unclassified-document one', () => {
    const fragment = accessScopeSqlFragment('doc');

    expect(fragment).toContain('doc.departamento_id IS NULL');
    expect(fragment).toContain('doc.criado_por = :userId');
    expect(fragment).not.toContain('document.departamento_id');
  });
});

describe('podeAlterarDocumento', () => {
  const scope = { userId: 'user-1', userDepartamentoIds: ['dept-1'] };

  it.each([
    ['a privileged user (no scope), any document', { departamentoId: 'dept-2', criadoPor: null }, null, true],
    ['a document of the user departamento', { departamentoId: 'dept-1', criadoPor: null }, scope, true],
    ['a document of another departamento', { departamentoId: 'dept-2', criadoPor: 'user-1' }, scope, false],
    ['a document without departamento created by the user', { departamentoId: null, criadoPor: 'user-1' }, scope, true],
    ['a document without departamento created by someone else', { departamentoId: null, criadoPor: 'user-2' }, scope, false],
  ])('should decide %s', (_caso, document, escopo, esperado) => {
    expect(podeAlterarDocumento(document, escopo)).toBe(esperado);
  });
});

describe('escopoDeEscritaSqlFragment', () => {
  it('mirrors podeAlterarDocumento: own departamento or, without departamento, the author', () => {
    const fragment = escopoDeEscritaSqlFragment('doc');

    expect(fragment).toContain('doc.departamento_id = ANY(:userDepartamentoIds)');
    expect(fragment).toContain('doc.departamento_id IS NULL AND doc.criado_por = :userId');
    expect(fragment).not.toContain('PUBLICO');
  });
});
