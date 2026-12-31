import { lerPdf } from '../../../../test/fakes/texto-do-pdf';
import { gerarPdf, type ConteudoDoPdf } from './gerar-pdf';

const CONTEUDO: ConteudoDoPdf = {
  titulo: 'Termo de Eliminação nº 01/2026',
  empresa: 'Fundação São João',
  cnpj: '11.222.333/0001-81',
  dados: [['Descrição', 'Órgão, instituição e “aspas” — travessão']],
  colunas: [{ titulo: 'Item', largura: 0.7 }, { titulo: 'Classe', largura: 0.3 }],
  linhas: [{ celulas: ['Dossiê: Ações', '010'] }, { celulas: ['Ata nº 1', ''], detalhe: true }],
  notas: ['Observação final'],
  assinaturas: [['Conceição Araújo', 'Arquivista']],
};

const semQuebras = (texto: string): string => texto.replace(/\s+/g, ' ');

describe('gerarPdf', () => {
  it('should write the accents of Portuguese, the data, the table, the notes and who signs', async () => {
    const texto = semQuebras(lerPdf(await gerarPdf(CONTEUDO)).texto);

    for (const trecho of [
      'Termo de Eliminação nº 01/2026', 'Fundação São João · CNPJ 11.222.333/0001-81',
      'Órgão, instituição e “aspas” — travessão', 'Dossiê: Ações', 'Ata nº 1', 'Observação final', 'Conceição Araújo',
    ]) {
      expect(texto).toContain(trecho);
    }
  });

  it('should keep the text readable when a character has no drawing in the font', async () => {
    const { texto } = lerPdf(await gerarPdf({ ...CONTEUDO, notas: ['Relatório 日本 fim\nda linha'] }));

    expect(semQuebras(texto)).toContain('Relatório ?? fim da linha');
  });

  it('should repeat the header of the table and the footer on every page', async () => {
    const linhas = Array.from({ length: 150 }, (_, i) => ({ celulas: [`Item ${i + 1}`, '010'] }));

    const { texto, paginas } = lerPdf(await gerarPdf({ ...CONTEUDO, linhas }));

    expect(paginas).toBeGreaterThan(3);
    expect(texto.match(/© 2026 Systa Marketing e Tecnologia/g)).toHaveLength(paginas);
    expect(semQuebras(texto)).toContain(`Página ${paginas} de ${paginas}`);
    expect(texto.match(/^Classe$/gm)?.length).toBeGreaterThanOrEqual(paginas - 1);
    expect(texto).toMatch(/^Item 150$/m);
  });

  it('should accept a ato with nothing to list', async () => {
    expect(lerPdf(await gerarPdf({ ...CONTEUDO, linhas: [], notas: [] })).paginas).toBe(1);
  });
});
