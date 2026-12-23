import { nomeDoDocumentoPeloFicheiro } from './nome-documento';

describe('nomeDoDocumentoPeloFicheiro', () => {
  it.each([
    ['contrato.pdf', 'contrato'],
    ['Ata 12.03.2026.docx', 'Ata 12.03.2026'],
    ['sem extensão', 'sem extensão'],
    ['a.pdf', 'a.pdf'],
    ['.txt', '.txt'],
  ])('should turn %s into %s', (ficheiro, nome) => {
    expect(nomeDoDocumentoPeloFicheiro(ficheiro)).toBe(nome);
  });

  it('should fit the limit of the nome', () => {
    expect(nomeDoDocumentoPeloFicheiro(`${'x'.repeat(250)}.pdf`)).toHaveLength(200);
  });
});
