import { AppDeDocumentos } from '../fakes/app-de-documentos';
import { DEPARTAMENTOS } from '../fixtures/acesso-aos-documentos';

const DONO = DEPARTAMENTOS.dono;
const ID = 'b7f3c1de-2f5e-4c55-9a51-0d6a2f8f4b11';
const ITENS = [{ tipo: 'DOCUMENTO', id: ID }];

// O pedido que não se aceita, rota por rota. O que cada ato faz se prova no Postgres, em `test/db`.
describe('Gestão documental, os pedidos (integration)', () => {
  const app = new AppDeDocumentos();

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.repor());

  const lista = (caminho: string) => ['get', caminho, {}] as const;

  it.each([
    ['uma aba que não existe', ...lista(`/avaliacao?departamentoId=${DONO}&aba=TODAS`)],
    ['sem a aba', ...lista(`/avaliacao?departamentoId=${DONO}`)],
    ['a página zero', ...lista(`/avaliacao?departamentoId=${DONO}&aba=ELIMINACAO&page=0`)],
    ['uma página de 101', ...lista(`/avaliacao?departamentoId=${DONO}&aba=ELIMINACAO&limit=101`)],
    ['nenhum item', 'post', '/avaliacao', { itens: [], decisao: 'ELIMINAR' }],
    ['itens demais', 'post', '/avaliacao', { itens: Array.from({ length: 201 }, () => ITENS[0]), decisao: 'ELIMINAR' }],
    ['um tipo de item que não existe', 'post', '/avaliacao', { itens: [{ tipo: 'ARQUIVO', id: ID }], decisao: 'ELIMINAR' }],
    ['um id malformado', 'post', '/avaliacao', { itens: [{ tipo: 'DOSSIE', id: '1' }], decisao: 'ELIMINAR' }],
    ['uma decisão que não existe', 'post', '/avaliacao', { itens: ITENS, decisao: 'GUARDAR' }],
    ['um dia que não existe', 'post', '/avaliacao', { itens: ITENS, decisao: 'PRORROGAR', justificativa: 'x', prorrogadoAte: '2099-02-30' }],
    ['uma data com hora', 'post', '/avaliacao', { itens: ITENS, decisao: 'PRORROGAR', justificativa: 'x', prorrogadoAte: '2099-02-03T10:00:00Z' }],
    ['um campo a mais', 'post', '/avaliacao', { itens: ITENS, decisao: 'ELIMINAR', decididoPor: ID }],
    ['um envio sem motivo', 'post', '/avaliacao/envios', { documentId: ID, motivo: '   ' }],
    ['manter um id malformado', 'delete', '/avaliacao/envios/1', {}],
  ] as const)('should answer 400 to %s', async (_caso, metodo, caminho, corpo) => {
    await app.pedir(metodo, caminho, 'gestor no dono').send(corpo).expect(400);
  });

  it('should exist only in the GED', async () => {
    app.modoUso = 'RED';

    await app.pedir('get', `/avaliacao?departamentoId=${DONO}&aba=ELIMINACAO`, 'gestor no dono').expect(403);
    await app.pedir('post', '/avaliacao', 'gestor no dono').send({ itens: ITENS, decisao: 'ELIMINAR' }).expect(403);
  });
});
