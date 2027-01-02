import { randomUUID } from 'crypto';
import { DocumentAccessUser, Dossie } from '@ged/database';
import { AppDeDocumentos, TIPO_DOCUMENTAL_ID, idDoCaso as caso } from '../fakes/app-de-documentos';
import { TIPO, pdf } from '../fixtures/conteudos';
import { DEPARTAMENTOS, idDaPessoa, type NomeDaPessoa } from '../fixtures/acesso-aos-documentos';

const { dono: DONO } = DEPARTAMENTOS;
const INFORME = 'Informe o Fundamento do Nível de acesso';
const DESCREVA = 'Descreva o Fundamento "Outro"';
const SO_OUTRO = 'Só o Fundamento "Outro" leva um texto';
const SEM_NO_PUBLICO = 'Documento Público não tem Fundamento';

const NADA = { fundamento: null, fundamentoTexto: null };
const PESSOAIS = { fundamento: 'DADOS_PESSOAIS', fundamentoTexto: null };

/** Por que um Documento é Restrito ou Sigiloso, pela API: quando se pede, quando se apaga e quem o lê. */
describe('Fundamento do Nível de acesso (integration)', () => {
  const app = new AppDeDocumentos();

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.repor());

  const alterar = (id: string, dados: Record<string, unknown>, quem: NomeDaPessoa = 'gestor no dono') =>
    app.pedir('patch', id, quem).send(dados);
  const daAuditoria = () => {
    const [[dados]] = app.auditoria.mock.calls;
    return [dados.dadosAnteriores, dados.dadosNovos];
  };

  describe('Protocolar', () => {
    const QUEM = 'gestor no dono';
    beforeEach(() => {
      app.modoUso = 'RED';
      app.darPerfil(QUEM, DONO, ['VISUALIZAR', 'PROTOCOLAR', 'GERENCIAR_NIVEL_ACESSO']);
    });

    const protocolar = (campos: Record<string, string>) => {
      const pedido = app
        .pedir('post', '', QUEM)
        .field('origem', 'NATO_DIGITAL')
        .field('tipoDocumentalId', TIPO_DOCUMENTAL_ID)
        .field('departamentoId', DONO);
      for (const [campo, valor] of Object.entries(campos)) pedido.field(campo, valor);
      return pedido.attach('arquivo', pdf(), { filename: 'conteudo.pdf', contentType: TIPO.PDF });
    };
    const SIGILOSO = { nivelAcesso: 'SIGILOSO', 'accessUserIds[]': idDaPessoa(QUEM) };

    it.each([
      ['a Restrito', { nivelAcesso: 'RESTRITO' }, INFORME],
      ['a Sigiloso', SIGILOSO, INFORME],
      ['one with no level, which is born Restrito', {}, INFORME],
      ['an empty one', { fundamento: '' }, INFORME],
      ['"Outro" with no text', { fundamento: 'OUTRO' }, DESCREVA],
      ['"Outro" with a blank text', { fundamento: 'OUTRO', fundamentoTexto: '   ' }, DESCREVA],
      ['a text with another option', { fundamento: 'DADOS_PESSOAIS', fundamentoTexto: 'CPF' }, SO_OUTRO],
      ['a text with no option', { fundamentoTexto: 'CPF' }, INFORME],
      ['one in a Público', { nivelAcesso: 'PUBLICO', fundamento: 'DADOS_PESSOAIS' }, SEM_NO_PUBLICO],
    ])('should refuse %s, before keeping the Conteúdo', async (_caso, campos, mensagem) => {
      const { body } = await protocolar(campos).expect(400);

      expect(body.error.message).toContain(mensagem);
      expect(app.guardar).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown option', { fundamento: 'PORQUE_SIM' }],
      ['a text over 200 characters', { fundamento: 'OUTRO', fundamentoTexto: 'a'.repeat(201) }],
    ])('should refuse %s', async (_caso, campos) => {
      const { body } = await protocolar(campos).expect(400);

      expect(JSON.stringify(body)).toMatch(/Fundamento/);
      expect(app.guardar).not.toHaveBeenCalled();
    });

    it.each([
      ['a Restrito', { fundamento: 'DADOS_PESSOAIS' }, PESSOAIS],
      ['a Sigiloso', { ...SIGILOSO, fundamento: 'SEGREDO_COMERCIAL' }, { fundamento: 'SEGREDO_COMERCIAL', fundamentoTexto: null }],
      [
        '"Outro"',
        { fundamento: 'OUTRO', fundamentoTexto: ` ${'a'.repeat(200)} ` },
        { fundamento: 'OUTRO', fundamentoTexto: 'a'.repeat(200) },
      ],
      ['a Público, which has none', { nivelAcesso: 'PUBLICO' }, NADA],
    ])('should keep, answer and audit the one of %s', async (_caso, campos, esperado) => {
      const { body } = await protocolar(campos).expect(201);

      expect(body).toMatchObject(esperado);
      expect(app.gravado(body.id)).toMatchObject(esperado);
      expect(daAuditoria()).toEqual([null, expect.objectContaining(esperado)]);
    });

    it('should ask for it, and accept it, from who cannot manage the level', async () => {
      app.darPerfil(QUEM, DONO, ['VISUALIZAR', 'PROTOCOLAR']);

      await protocolar({}).expect(400);
      const { body } = await protocolar({ fundamento: 'DADOS_PESSOAIS' }).expect(201);
      expect(body).toMatchObject({ nivelAcesso: 'RESTRITO', ...PESSOAIS });
    });

    it('should answer a repeated envio registered before there was a Fundamento', async () => {
      const envioId = randomUUID();
      const { body } = await protocolar({ envioId, fundamento: 'DADOS_PESSOAIS' }).expect(201);
      Object.assign(app.gravado(body.id), NADA);

      const { body: repetido } = await protocolar({ envioId }).expect(201);

      expect(repetido).toMatchObject({ id: body.id, jaRegistrado: true, ...NADA });
    });
  });

  describe('mudar o Nível de acesso', () => {
    it.each([
      ['Público', { nivelAcesso: 'RESTRITO' }],
      ['Restrito', { nivelAcesso: 'SIGILOSO', accessUserIds: [idDaPessoa('gestor no dono')] }],
    ])('should ask for it to close a %s, even if there is one already', async (titulo, dados) => {
      const id = caso(titulo);
      if (titulo === 'Restrito') Object.assign(app.gravado(id), PESSOAIS);
      const antes = { ...app.gravado(id) };

      const { body } = await alterar(id, dados).expect(400);

      expect(body.error.message).toContain(INFORME);
      expect(app.gravado(id)).toEqual(antes);
      expect(app.auditoria).not.toHaveBeenCalled();
      const { body: mudado } = await alterar(id, { ...dados, fundamento: 'OUTRO', fundamentoTexto: 'Licitação' }).expect(200);
      expect(mudado).toMatchObject({ nivelAcesso: dados.nivelAcesso, fundamento: 'OUTRO', fundamentoTexto: 'Licitação' });
    });

    it('should ask for it to lower a Sigiloso to Restrito', async () => {
      const quem = 'liberada que é gestora no dono';

      await alterar(caso('Sigiloso'), { nivelAcesso: 'RESTRITO' }, quem).expect(400);
      await alterar(caso('Sigiloso'), { nivelAcesso: 'RESTRITO', fundamento: 'DADOS_PESSOAIS' }, quem).expect(200);
    });

    it('should erase it on opening to everyone, and keep both in the audit', async () => {
      const id = caso('Restrito');
      Object.assign(app.gravado(id), { fundamento: 'OUTRO', fundamentoTexto: 'Licitação' });

      await alterar(id, { nivelAcesso: 'PUBLICO', fundamento: 'DADOS_PESSOAIS' }).expect(400);
      const { body } = await alterar(id, { nivelAcesso: 'PUBLICO' }).expect(200);

      expect(body).toMatchObject({ nivelAcesso: 'PUBLICO', ...NADA });
      expect(app.gravado(id)).toMatchObject(NADA);
      expect(daAuditoria()).toEqual([
        expect.objectContaining({ fundamento: 'OUTRO', fundamentoTexto: 'Licitação' }),
        expect.objectContaining(NADA),
      ]);
    });
  });

  describe('sem mudar o Nível de acesso', () => {
    it.each([
      ['the data', { nome: 'Novo' }],
      ['the same level', { nivelAcesso: 'RESTRITO' }],
      ['the liberações', { departamentosAdicionais: [] }],
    ])('should not ask an older Documento for it when the pedido says %s', async (_caso, dados) => {
      const { body } = await alterar(caso('Restrito'), dados).expect(200);

      expect(body).toMatchObject(NADA);
    });

    it('should stay as it is when the pedido does not say it', async () => {
      Object.assign(app.gravado(caso('Restrito')), PESSOAIS);

      const { body } = await alterar(caso('Restrito'), { nome: 'Novo', nivelAcesso: 'RESTRITO' }).expect(200);

      expect(body).toMatchObject(PESSOAIS);
    });

    it('should be informed or corrected by who manages the level, and by no one else', async () => {
      const id = caso('Restrito');

      await alterar(id, { fundamento: 'DADOS_PESSOAIS' }, 'só edita no dono').expect(403);
      expect(app.gravado(id).fundamento ?? null).toBeNull();
      await alterar(id, { fundamento: 'OUTRO', fundamentoTexto: 'Licitação' }, 'só gerencia o nível no dono').expect(200);
      await alterar(id, { fundamento: 'DADOS_PESSOAIS' }, 'só gerencia o nível no dono').expect(200);
      expect(app.gravado(id)).toMatchObject(PESSOAIS);
    });

    it('should not be erased, nor given to a Público', async () => {
      Object.assign(app.gravado(caso('Restrito')), PESSOAIS);

      await alterar(caso('Restrito'), { fundamento: null }).expect(400);
      await alterar(caso('Público'), { fundamento: 'DADOS_PESSOAIS' }).expect(400);
      expect(app.gravado(caso('Restrito'))).toMatchObject(PESSOAIS);
    });
  });

  it('should be neither asked nor made up by the cascade of the Dossiê', async () => {
    const { id: dossieId } = app.banco.inserir(Dossie, {
      nome: 'Dossiê', departamentoId: DONO, nivelAcesso: 'PUBLICO', status: 'ABERTO', classeId: null, temporalidadeId: null,
      arquivoId: null,
    });
    const publico = app.documento({ id: randomUUID(), dossieId, nivelAcesso: 'PUBLICO' }).id;
    const restrito = app.documento({ id: randomUUID(), dossieId, fundamento: 'DADOS_PESSOAIS', fundamentoTexto: null }).id;

    await app.pedir('patch', `/dossies/${dossieId}`, 'gestor no dono').send({ nivelAcesso: 'SIGILOSO' }).expect(200);

    expect(app.gravado(publico).nivelAcesso).toBe('SIGILOSO');
    expect(app.gravado(publico).fundamento ?? null).toBeNull();
    expect(app.gravado(restrito)).toMatchObject({ nivelAcesso: 'SIGILOSO', ...PESSOAIS });
  });

  it('should be read in the detail by who sees the Documento, and in the Auditoria only by who can open a Sigiloso', async () => {
    const id = caso('Restrito');
    const QUEM = 'gestor no dono';
    app.banco.inserir(DocumentAccessUser, { documentId: id, usuarioId: idDaPessoa(QUEM) });
    const texto = 'Apuração interna';
    await alterar(id, {
      nivelAcesso: 'SIGILOSO', accessUserIds: [idDaPessoa(QUEM)], fundamento: 'OUTRO', fundamentoTexto: texto,
    }).expect(200);

    const { body } = await app.pedir('get', id, QUEM).expect(200);
    expect(body).toMatchObject({ fundamento: 'OUTRO', fundamentoTexto: texto });
    const { body: escondido } = await app.pedir('get', id, 'só vê no dono').expect(404);
    expect(JSON.stringify(escondido)).not.toContain(texto);
    const { body: auditoria } = await app.pedir('get', '/audit-logs', 'auditor').expect(200);
    expect(auditoria.data[0]).toMatchObject({ acao: 'ATUALIZAR_DOCUMENTO', itemSigiloso: true });
    expect(JSON.stringify(auditoria)).not.toContain(texto);
  });
});
