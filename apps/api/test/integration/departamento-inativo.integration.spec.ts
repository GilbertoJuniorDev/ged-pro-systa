import { Arquivo, ArquivoDepartment, Department, Document, DocumentAccessDepartment, Dossie } from '@ged/database';
import { CASOS_DE_ARQUIVO, CASOS_DE_DOSSIE } from '../fixtures/acesso-aos-arquivos-e-dossies';
import { DEPARTAMENTOS, type NomeDaPessoa } from '../fixtures/acesso-aos-documentos';
import { AppDeDocumentos, TIPO_DOCUMENTAL_ID, idDoCaso } from '../fakes/app-de-documentos';

// O que um departamento inativo guarda abre como antes e ninguém altera, e nada entra nele, por rota nenhuma
// (spec #79, ticket #92). Decisão de produção sobre o gabarito em memória.

const { dono: DONO, adicional: ADICIONAL, outro: OUTRO } = DEPARTAMENTOS;
const QUEM: readonly NomeDaPessoa[] = ['gestor com sigilosos no dono', 'todos os departamentos, com sigilosos no dono', 'Super Admin'];
const SO_LEITURA = 'O departamento está inativo: o que ele guarda é só para leitura';
const NAO_RECEBE = 'Este departamento está inativo e não recebe itens';

type Metodo = 'post' | 'patch' | 'delete';
type Pedido = readonly [Metodo, string, object?];

const DOCUMENTO = idDoCaso('Restrito');
const [DOSSIE] = CASOS_DE_DOSSIE;
const ARQUIVO = CASOS_DE_ARQUIVO.find((caso) => caso.adicional === null)!;

describe('Departamento inativo (integration)', () => {
  const app = new AppDeDocumentos();

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.reporAcervo());

  const inativar = (id: string) => {
    app.banco.linhas(Department).find((d) => d.id === id)!.isActive = false;
  };
  const retrato = () =>
    JSON.stringify(
      [Document, DocumentAccessDepartment, Dossie, Arquivo, ArquivoDepartment].map((entidade) =>
        app.banco.linhas<object>(entidade),
      ),
    );

  async function recusa([metodo, caminho, corpo]: Pedido, quem: NomeDaPessoa, status: number, mensagem?: string) {
    const antes = retrato();
    const resposta = await app.pedir(metodo, caminho, quem).send(corpo ?? {});
    expect({ quem, caminho, status: resposta.status }).toEqual({ quem, caminho, status });
    if (mensagem) expect(resposta.body.error.message).toBe(mensagem);
    expect(retrato()).toBe(antes);
    expect(app.auditoria).not.toHaveBeenCalled();
  }

  const documento = `/documents/${DOCUMENTO}`;
  const dossie = `/dossies/${DOSSIE.id}`;
  const arquivo = `/arquivos/${ARQUIVO.id}`;
  const ALTERACOES: ReadonlyArray<readonly [Pedido, ReadonlyArray<'RED' | 'GED'>]> = [
    [['patch', documento, { nome: 'Outro nome' }], ['RED', 'GED']],
    [['patch', documento, { departamentoId: OUTRO }], ['RED', 'GED']],
    [['patch', documento, { nivelAcesso: 'PUBLICO' }], ['RED', 'GED']],
    [['patch', `${documento}/transferir`], ['GED']],
    [['patch', `${documento}/recolher`], ['GED']],
    [['patch', `${documento}/adotar-temporalidade-vigente`], ['GED']],
    [['delete', documento, { motivo: 'Duplicado' }], ['RED']],
    [['post', `${documento}/pedido-exclusao`, { motivo: 'Duplicado' }], ['GED']],
    [['patch', dossie, { nome: 'Outro nome' }], ['RED', 'GED']],
    [['patch', `${dossie}/encerrar`], ['RED', 'GED']],
    [['delete', dossie], ['RED', 'GED']],
    [['patch', arquivo, { nome: 'Outro nome' }], ['RED', 'GED']],
    [['patch', arquivo, { departamentosAdicionais: [{ departamentoId: OUTRO }] }], ['RED', 'GED']],
    [['patch', `${arquivo}/encerrar`], ['RED', 'GED']],
    [['delete', arquivo], ['RED', 'GED']],
  ];

  describe.each(['RED', 'GED'] as const)('no %s', (modo) => {
    beforeEach(() => {
      app.modoUso = modo;
    });

    it.each(ALTERACOES.filter(([, modos]) => modos.includes(modo)))(
      'should alter nothing it holds: %j',
      async (pedido) => {
        inativar(DONO);
        for (const quem of QUEM) await recusa(pedido, quem, 403, SO_LEITURA);
      },
    );

    it('should not restore from the Lixeira into it', async () => {
      Object.assign(app.gravado(DOCUMENTO), { excluidoEm: new Date(), motivoExclusao: 'x' });
      inativar(DONO);
      for (const quem of QUEM) await recusa(['post', `${documento}/restaurar`], quem, 403, SO_LEITURA);
    });

    it('should not decide a pedido de exclusão there', async () => {
      if (modo === 'RED') return;
      Object.assign(app.gravado(DOCUMENTO), { exclusaoSolicitadaEm: new Date(), exclusaoSolicitadaPor: null });
      inativar(DONO);
      for (const decisao of ['aprovar', 'recusar']) {
        await recusa(['post', `${documento}/pedido-exclusao/${decisao}`, { motivo: 'Não procede' }], 'Super Admin', 403);
      }
    });

    it('should not create a Dossiê or an Arquivo in it', async () => {
      inativar(DONO);
      for (const quem of QUEM) {
        await recusa(['post', '/dossies', { nome: 'Novo', departamentoId: DONO }], quem, 403);
        await recusa(['post', '/arquivos', { nome: 'Novo', departamentoId: DONO }], quem, 403);
      }
    });

    it('should not be the destination of a Documento, nor be shared with', async () => {
      inativar(OUTRO);
      const adicionais = { departamentosAdicionais: [{ departamentoId: OUTRO }] };
      for (const quem of QUEM) {
        await recusa(['patch', documento, { departamentoId: OUTRO }], quem, 400, NAO_RECEBE);
        await recusa(['patch', documento, adicionais], quem, 400, NAO_RECEBE);
        await recusa(['patch', arquivo, adicionais], quem, 400, NAO_RECEBE);
        await recusa(['post', '/arquivos', { nome: 'Novo', departamentoId: DONO, ...adicionais }], quem, 400, NAO_RECEBE);
      }
    });

    it('should not be shared with when protocolando, and keep no Conteúdo', async () => {
      inativar(OUTRO);
      const resposta = await app
        .pedir('post', '', 'Super Admin', { ativo: DONO })
        .field('origem', 'NATO_DIGITAL')
        .field('tipoDocumentalId', TIPO_DOCUMENTAL_ID)
        .field('departamentoId', DONO)
        .field('departamentosAdicionais[0][departamentoId]', OUTRO)
        .attach('arquivo', Buffer.from('%PDF-1.4\n%%EOF'), { filename: 'a.pdf', contentType: 'application/pdf' });

      expect(resposta.status).toBe(400);
      expect(resposta.body.error.message).toBe(NAO_RECEBE);
      expect(app.guardar).not.toHaveBeenCalled();
    });
  });

  it('should keep or take back what was already shared, and never widen it', async () => {
    const compartilhado = CASOS_DE_ARQUIVO.find((caso) => caso.adicional === 'LEITURA')!;
    const caminho = `/arquivos/${compartilhado.id}`;
    inativar(ADICIONAL);

    await recusa(
      ['patch', caminho, { departamentosAdicionais: [{ departamentoId: ADICIONAL, tipo: 'EDICAO' }] }],
      'Super Admin',
      400,
      NAO_RECEBE,
    );
    await app
      .pedir('patch', caminho, 'Super Admin')
      .send({ nome: 'Outro', departamentosAdicionais: [{ departamentoId: ADICIONAL, tipo: 'LEITURA' }] })
      .expect(200);
    await app.pedir('patch', caminho, 'Super Admin').send({ departamentosAdicionais: [] }).expect(200);
    expect(app.banco.linhas(ArquivoDepartment).filter((l) => l.arquivoId === compartilhado.id)).toEqual([]);
  });

  it('should open what it holds, read only, saying so', async () => {
    inativar(DONO);
    for (const quem of QUEM) {
      for (const caminho of [documento, dossie, arquivo]) {
        const { body } = await app.pedir('get', caminho, quem).expect(200);
        expect({ caminho, inativo: body.departamentoInativo, acoes: body.acoes.filter((a: string) => a !== 'BAIXAR') }).toEqual({
          caminho,
          inativo: true,
          acoes: [],
        });
      }
      await app.pedir('get', `${documento}/download`, quem).expect(200);
    }
  });
});
