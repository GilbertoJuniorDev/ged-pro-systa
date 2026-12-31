import { codigoDaFalha } from './codigo-da-falha';

describe('codigoDaFalha', () => {
  it.each([
    [Object.assign(new Error('connect ECONNREFUSED'), { code: 'ESOCKET' }), 'ESOCKET'],
    [Object.assign(new Error('550 http://x/convite#codigo=abc'), { code: 'EMESSAGE', responseCode: 550 }), 'EMESSAGE 550'],
    [new Error('http://x/convite#codigo=abc'), 'falha sem código'],
    ['http://x/convite#codigo=abc', 'falha sem código'],
    [undefined, 'falha sem código'],
  ])('should bring only the codes of the failure', (falha, codigo) => {
    expect(codigoDaFalha(falha)).toBe(codigo);
  });
});
