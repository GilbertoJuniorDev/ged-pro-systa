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

  it('should not end with half an emoji when the limit falls on one', () => {
    expect(nomeDoDocumentoPeloFicheiro(`${'x'.repeat(199)}📄.pdf`)).toBe('x'.repeat(199));
    expect(nomeDoDocumentoPeloFicheiro(`${'x'.repeat(198)}📄.pdf`)).toBe(`${'x'.repeat(198)}📄`);
  });
});
