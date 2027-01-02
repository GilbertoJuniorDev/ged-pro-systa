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
  /** Inativado por outra pessoa depois que o pedido foi conferido e antes de gravar. */
  const inativarAoGravar = (id: string) => {
    const { dataSource } = app.banco;
    const { transaction } = dataSource;
    jest.spyOn(dataSource, 'transaction').mockImplementationOnce((...pedido: unknown[]) => {
      inativar(id);
      return Reflect.apply(transaction, dataSource, pedido) as Promise<unknown>;
    });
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
        .field('fundamento', 'DADOS_PESSOAIS')
        .field('tipoDocumentalId', TIPO_DOCUMENTAL_ID)
        .field('departamentoId', DONO)
        .field('departamentosAdicionais[0][departamentoId]', OUTRO)
        .attach('arquivo', Buffer.from('%PDF-1.4\n%%EOF'), { filename: 'a.pdf', contentType: 'application/pdf' });

      expect(resposta.status).toBe(400);
      expect(resposta.body.error.message).toBe(NAO_RECEBE);
      expect(app.guardar).not.toHaveBeenCalled();
    });

    it('should receive nothing when it is inactivated between the check and the write', async () => {
      for (const corpo of [{ departamentoId: OUTRO }, { departamentosAdicionais: [{ departamentoId: OUTRO }] }]) {
        inativarAoGravar(OUTRO);
        const resposta = await app.pedir('patch', documento, 'Super Admin').send(corpo);
        expect([corpo, resposta.status, resposta.body.error?.message]).toEqual([corpo, 400, NAO_RECEBE]);
        expect(app.gravado(DOCUMENTO).departamentoId).toBe(DONO);
        expect(app.auditoria).not.toHaveBeenCalled();
        app.reporAcervo();
      }
    });
  });

  it('should keep no Conteúdo when it is inactivated during the Protocolar', async () => {
    app.modoUso = 'RED';
    inativarAoGravar(DONO);
    const resposta = await app
      .pedir('post', '', 'Super Admin', { ativo: DONO })
      .field('origem', 'NATO_DIGITAL')
      .field('fundamento', 'DADOS_PESSOAIS')
      .field('tipoDocumentalId', TIPO_DOCUMENTAL_ID)
      .field('departamentoId', DONO)
      .attach('arquivo', Buffer.from('%PDF-1.4\n%%EOF'), { filename: 'a.pdf', contentType: 'application/pdf' });

    expect([resposta.status, resposta.body.error?.message]).toEqual([400, NAO_RECEBE]);
    expect(app.guardar).toHaveBeenCalledTimes(1);
    expect(app.descartar).toHaveBeenCalledTimes(1);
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

// Fora das listas de trabalho, o que um Dossiê ou Arquivo guarda se lista pelo próprio item.
describe('Conteúdo de um item (integration)', () => {
  const app = new AppDeDocumentos();

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => {
    app.reporAcervo();
    app.banco.linhas(Department).find((d) => d.id === DONO)!.isActive = false;
    Object.assign(app.banco.linhas(Dossie).find((d) => d.id === DOSSIE.id)!, { arquivoId: ARQUIVO.id });
  });

  it('should list the Documentos of a Dossiê, only for who sees it, asking only for what the person sees', async () => {
    const caminho = `/documents/do-dossie/${DOSSIE.id}`;

    const { body } = await app.pedir('get', `${caminho}?page=2&limit=5&search=x`, 'só vê no dono').expect(200);

    expect(body).toMatchObject({ data: [], total: 0 });
    expect(app.consultas).toHaveBeenLastCalledWith(
      expect.objectContaining({ dossieId: DOSSIE.id, page: 2, limit: 5, search: 'x', acesso: expect.anything() }),
    );
    await app.pedir('get', caminho, 'consulta no adicional').expect(404);
    await app.pedir('get', '/documents/do-dossie/99999999-0000-4000-8000-000000000001', 'Super Admin').expect(404);
    await app.pedir('get', '/documents/do-dossie/abc', 'Super Admin').expect(400);
  });

  it('should list the Dossiês of an Arquivo, only those the person sees, with no changing action', async () => {
    const caminho = `/dossies/do-arquivo/${ARQUIVO.id}`;

    const { body } = await app.pedir('get', caminho, 'Super Admin').expect(200);

    expect(body.data.map((d: { id: string; acoes: string[] }) => [d.id, d.acoes])).toEqual([[DOSSIE.id, []]]);
    await app.pedir('get', caminho, 'consulta no adicional').expect(404);
  });

  it('should say for each Dossiê and Documento of an active departamento what the person can do, whatever the Departamento ativo', async () => {
    app.banco.linhas(Department).find((d) => d.id === DONO)!.isActive = true;
    app.listados = [app.gravado(DOCUMENTO)];
    const acoes = async (caminho: string, quem: NomeDaPessoa) => {
      const { body } = await app.pedir('get', caminho, quem, { ativo: OUTRO }).expect(200);
      return body.data.map((item: { acoes: string[] }) => item.acoes);
    };

    expect(await acoes(`/dossies/do-arquivo/${ARQUIVO.id}`, 'só vê no dono')).toEqual([[]]);
    expect(await acoes(`/documents/do-dossie/${DOSSIE.id}`, 'só vê no dono')).toEqual([[]]);
    expect(await acoes(`/documents/do-dossie/${DOSSIE.id}`, 'consulta no dono')).toEqual([['BAIXAR']]);
    const [doGestor] = await acoes(`/dossies/do-arquivo/${ARQUIVO.id}`, 'gestor no dono');
    expect(doGestor).toEqual(expect.arrayContaining(['GERENCIAR_DOSSIES', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO']));
    await app.pedir('get', `/documents/do-dossie/${DOSSIE.id}`, 'gestor no adicional').expect(404);
  });

  it('should show nothing of the Dossiês to who only sees the Arquivo by sharing', async () => {
    const compartilhado = CASOS_DE_ARQUIVO.find((caso) => caso.adicional === 'LEITURA')!;
    Object.assign(app.banco.linhas(Dossie).find((d) => d.id === DOSSIE.id)!, { arquivoId: compartilhado.id });

    const { body } = await app.pedir('get', `/dossies/do-arquivo/${compartilhado.id}`, 'consulta no adicional').expect(200);

    expect(body.data).toEqual([]);
  });
});
