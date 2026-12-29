import { escopoDeEscritaSqlFragment, podeAlterarDocumento } from './access-scope';

describe('podeAlterarDocumento', () => {
  const scope = { userId: 'user-1', userDepartamentoIds: ['dept-1'] };
  const restrito = { nivelAcesso: 'RESTRITO', pessoasLiberadas: [] } as const;
  const sigiloso = { nivelAcesso: 'SIGILOSO', departamentoId: 'dept-1', criadoPor: null } as const;

  it.each([
    ['a privileged user (no scope), any document', { ...restrito, departamentoId: 'dept-2', criadoPor: null }, null, true],
    ['a document of the user departamento', { ...restrito, departamentoId: 'dept-1', criadoPor: null }, scope, true],
    ['a document of another departamento', { ...restrito, departamentoId: 'dept-2', criadoPor: 'user-1' }, scope, false],
    ['a document without departamento created by the user', { ...restrito, departamentoId: null, criadoPor: 'user-1' }, scope, true],
    ['a document without departamento created by someone else', { ...restrito, departamentoId: null, criadoPor: 'user-2' }, scope, false],
    ['a Sigiloso of the user departamento, without liberação', { ...sigiloso, pessoasLiberadas: ['user-2'] }, scope, false],
    ['a Sigiloso of the user departamento, with liberação', { ...sigiloso, pessoasLiberadas: ['user-1'] }, scope, true],
    ['a Sigiloso of another departamento, with liberação', { ...sigiloso, departamentoId: 'dept-2', pessoasLiberadas: ['user-1'] }, scope, false],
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
