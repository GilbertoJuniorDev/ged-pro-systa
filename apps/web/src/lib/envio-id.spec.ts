import { EnvioIds } from './envio-id';

const ficheiro = (nome: string, conteudo = 'x', lastModified = 1): File =>
  new File([conteudo], nome, { lastModified });

describe('EnvioIds', () => {
  it('should repeat the id when the same file is chosen again', () => {
    const ids = new EnvioIds();

    expect(ids.de(ficheiro('contrato.pdf'))).toBe(ids.de(ficheiro('contrato.pdf')));
  });

  it.each([
    ['name', ficheiro('outro.pdf')],
    ['size', ficheiro('contrato.pdf', 'xy')],
    ['date', ficheiro('contrato.pdf', 'x', 2)],
  ])('should give another id when the file has another %s', (_diferenca, outro) => {
    const ids = new EnvioIds();

    expect(ids.de(outro)).not.toBe(ids.de(ficheiro('contrato.pdf')));
  });

  it('should give another id after the file is forgotten, keeping those of the others', () => {
    const ids = new EnvioIds();
    const recusado = ids.de(ficheiro('contrato.pdf'));
    const doOutro = ids.de(ficheiro('outro.pdf'));

    ids.esquecer(ficheiro('contrato.pdf'));

    expect(ids.de(ficheiro('contrato.pdf'))).not.toBe(recusado);
    expect(ids.de(ficheiro('outro.pdf'))).toBe(doOutro);
  });

  it('should not share ids between forms', () => {
    expect(new EnvioIds().de(ficheiro('contrato.pdf'))).not.toBe(new EnvioIds().de(ficheiro('contrato.pdf')));
  });
});
