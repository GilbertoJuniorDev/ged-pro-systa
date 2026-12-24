import { RECUSA_DE_CLASSE } from '@ged/types';
import { ApiError } from './api-client';
import { recusaNoRed } from './recusas-de-classe';

const PADRAO = 'Erro ao remover categoria';

const recusada = (mensagem: string, details?: unknown): ApiError =>
  new ApiError(mensagem, 409, 'CONFLICT', details);

describe('recusaNoRed', () => {
  it.each([
    ['CODIGO_DUPLICADO', 'Já existe uma categoria com este código.'],
    ['NAO_ENCONTRADA', 'Categoria não encontrada.'],
    ['MAE_NAO_ENCONTRADA', 'A categoria superior não existe mais.'],
    ['CICLO', 'Uma categoria não pode ficar dentro dela mesma.'],
    ['MAE_COM_TEMPORALIDADE', 'A categoria superior guarda registros do modo GED e não pode ter subcategorias.'],
    ['TEM_FILHAS', 'Não é possível remover: a categoria tem subcategorias.'],
    ['TEM_TEMPORALIDADE', 'Não é possível remover: a categoria guarda registros do modo GED.'],
    ['EM_USO', 'Não é possível remover: existem Dossiês ou Documentos nesta categoria.'],
  ])('should say %s with the words of the RED, whatever the API message', (recusa, naTela) => {
    expect(recusaNoRed(recusada('A API mudou esta frase', { recusa }), PADRAO)).toBe(naTela);
  });

  it('should have words for every refusal the API can send', () => {
    for (const recusa of Object.values(RECUSA_DE_CLASSE)) {
      expect(recusaNoRed(recusada('Texto da API', { recusa }), PADRAO)).not.toBe('Texto da API');
    }
  });

  it.each(['A Classe está em análise', 'Sem Temporalidade vigente', 'Fora do Plano de Classificação'])(
    'should use the default text when an unknown refusal speaks of the GED: %s',
    (mensagem) => {
      expect(recusaNoRed(recusada(mensagem, { recusa: 'RECUSA_NOVA' }), PADRAO)).toBe(PADRAO);
      expect(recusaNoRed(recusada(mensagem), PADRAO)).toBe(PADRAO);
    },
  );

  it('should keep a message that has no word of the GED', () => {
    expect(recusaNoRed(recusada('Departamento não encontrado'), PADRAO)).toBe('Departamento não encontrado');
    expect(recusaNoRed(new Error('Falha de rede'), PADRAO)).toBe('Falha de rede');
  });

  it('should use the default text when what failed is not an Error', () => {
    expect(recusaNoRed('qualquer coisa', PADRAO)).toBe(PADRAO);
  });
});
