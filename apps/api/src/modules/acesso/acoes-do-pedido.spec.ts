import { ForbiddenException } from '@nestjs/common';
import { acoesDoPedido, exigirAcoes, mudaDeNivel, trazDados } from './acoes-do-pedido';

describe('O que um pedido exige', () => {
  const mensagens = { EDITAR: 'sem editar', CLASSIFICAR: 'sem classificar', BAIXAR: 'sem baixar' } as const;
  const exigir = (acoes: (keyof typeof mensagens)[], pode: string[], inativo = false) => () =>
    exigirAcoes(acoes, { pode: (acao) => pode.includes(acao), mensagens, inativo });

  it('should let through who can do all of it, and refuse by the first one missing', () => {
    expect(exigir(['EDITAR', 'CLASSIFICAR'], ['CLASSIFICAR', 'EDITAR'])).not.toThrow();
    expect(exigir([], [])).not.toThrow();
    expect(exigir(['EDITAR', 'CLASSIFICAR'], ['EDITAR'])).toThrow(new ForbiddenException('sem classificar'));
  });

  it('should blame the inactive departamento for what changes the item, but not for downloading', () => {
    expect(exigir(['EDITAR'], [], true)).toThrow('O departamento está inativo');
    expect(exigir(['BAIXAR'], [], true)).toThrow(new ForbiddenException('sem baixar'));
  });

  it('should ask for what each changed part needs, and for one permission when nothing changes', () => {
    expect(acoesDoPedido([[true, 'EDITAR'], [false, 'NIVEL'], [true, 'CLASSIFICAR']], 'EDITAR')).toEqual(['EDITAR', 'CLASSIFICAR']);
    expect(acoesDoPedido([[false, 'NIVEL']], 'EDITAR')).toEqual(['EDITAR']);
  });

  it('should not take for a change what was not sent or is the same', () => {
    expect([trazDados({}), trazDados({ nome: undefined }), trazDados({ descricao: null })]).toEqual([false, false, true]);
    expect(([undefined, null, 'RESTRITO', 'SIGILOSO'] as const).map((nivel) => mudaDeNivel(nivel, 'RESTRITO')))
      .toEqual([false, false, false, true]);
  });
});
