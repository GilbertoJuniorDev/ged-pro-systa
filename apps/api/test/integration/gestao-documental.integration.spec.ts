import { Ato } from '@ged/database';
import { AppDeDocumentos } from '../fakes/app-de-documentos';
import { lerPdf } from '../fakes/texto-do-pdf';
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
    ['atos sem o tipo', ...lista(`/atos?departamentoId=${DONO}`)],
    ['itens de um tipo de ato que não existe', ...lista(`/atos/itens?departamentoId=${DONO}&tipo=ELIMINACAO`)],
    ['uma Classe malformada', ...lista(`/atos/itens?departamentoId=${DONO}&tipo=TRANSFERENCIA&classeId=1`)],
    ['um ato sem itens', 'post', '/atos', { departamentoId: DONO, tipo: 'TRANSFERENCIA', itens: [] }],
    ['uma justificativa longa demais', 'post', '/atos', { departamentoId: DONO, tipo: 'TRANSFERENCIA', itens: ITENS, justificativa: 'x'.repeat(1001) }],
    ['um PDF de um id malformado', ...lista('/atos/1/pdf')],
    ['uma página de Listagens que não existe', ...lista(`/eliminacao/listagens?departamentoId=${DONO}&page=0`)],
    ['uma Listagem sem itens', 'post', '/eliminacao/listagens', { departamentoId: DONO, itens: [] }],
    ['uma Listagem de um id malformado', ...lista('/eliminacao/listagens/1')],
    ['um PDF que não existe', ...lista(`/eliminacao/listagens/${ID}/pdf/guia`)],
    ['uma recusa sem motivo', 'post', `/eliminacao/listagens/${ID}/recusar`, { motivo: '  ' }],
    ['uma execução sem os descartes', 'post', `/eliminacao/listagens/${ID}/executar`, { confirmacao: '01/2026' }],
    ['um descarte sem método', 'post', `/eliminacao/listagens/${ID}/executar`, { confirmacao: '01/2026', descartes: [{ ...ITENS[0], metodo: ' ' }] }],
    ['um método longo demais', 'post', `/eliminacao/listagens/${ID}/executar`, { confirmacao: '01/2026', descartes: [{ ...ITENS[0], metodo: 'x'.repeat(201) }] }],
    ['manter um id malformado', 'delete', '/avaliacao/envios/1', {}],
  ] as const)('should answer 400 to %s', async (_caso, metodo, caminho, corpo) => {
    await app.pedir(metodo, caminho, 'gestor no dono').send(corpo).expect(400);
  });

  it('should deliver the Guia as a PDF file to download', async () => {
    const ato = app.banco.inserir(Ato, {
      tipo: 'TRANSFERENCIA', ano: 2026, sequencia: 7, departamentoId: DONO, departamentoNome: 'Financeiro',
      registradoPorNome: 'Ana', registradoEm: new Date('2026-12-31T12:00:00Z'), itens: [],
    });

    const { body, headers } = await app.pedir('get', `/atos/${ato.id}/pdf`, 'gestor no dono').responseType('blob').expect(200);

    expect(headers['content-type']).toBe('application/pdf');
    expect(headers['content-disposition']).toBe('attachment; filename="guia-de-transferencia-07-2026.pdf"');
    expect(lerPdf(body).texto).toContain('Guia de Transferência nº 07/2026');
  });

  it('should answer 404 to a Listagem that does not exist, whatever is asked of it', async () => {
    await app.pedir('get', `/eliminacao/listagens/${ID}`, 'gestor no dono').expect(404);
    for (const acao of ['aprovar', 'edital', 'cancelar']) {
      await app.pedir('post', `/eliminacao/listagens/${ID}/${acao}`, 'gestor no dono').expect(404);
    }
    await app.pedir('post', `/eliminacao/listagens/${ID}/recusar`, 'gestor no dono').send({ motivo: 'x' }).expect(404);
  });

  it('should refuse the execution while this version does not offer it', async () => {
    const { body } = await app
      .pedir('post', `/eliminacao/listagens/${ID}/executar`, 'Super Admin')
      .send({ confirmacao: '01/2026', descartes: [{ ...ITENS[0], metodo: 'Fragmentação' }] })
      .expect(409);
    expect(body.error.message).toContain('ainda não está disponível');
  });

  it('should exist only in the GED', async () => {
    app.modoUso = 'RED';

    await app.pedir('get', `/avaliacao?departamentoId=${DONO}&aba=ELIMINACAO`, 'gestor no dono').expect(403);
    await app.pedir('post', '/avaliacao', 'gestor no dono').send({ itens: ITENS, decisao: 'ELIMINAR' }).expect(403);
    await app.pedir('get', `/atos/${ID}/pdf`, 'gestor no dono').expect(403);
    await app.pedir('post', `/eliminacao/listagens/${ID}/aprovar`, 'gestor no dono').expect(403);
  });
});
