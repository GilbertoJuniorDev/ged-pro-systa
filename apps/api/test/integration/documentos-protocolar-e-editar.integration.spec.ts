import { randomUUID } from 'crypto';
import { Logger } from '@nestjs/common';
import { Classe, Department, DocumentAccessUser, Dossie, Temporalidade } from '@ged/database';
import { ACOES_NO_DOCUMENTO, type CodigoPermissao } from '@ged/types';
import { AppDeDocumentos, TIPO_DOCUMENTAL_ID, idDoCaso as caso } from '../fakes/app-de-documentos';
import { TIPO, pdf } from '../fixtures/conteudos';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoDocumento,
  pessoa,
  quemPode,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';

const { dono: DONO, adicional: ADICIONAL, outro: OUTRO } = DEPARTAMENTOS;
const INEXISTENTE = '99999999-0000-4000-8000-000000000001';
const EDITOR = ['VISUALIZAR', 'EDITAR_DOCUMENTOS'] as const;

/**
 * Quem protocola, edita, muda de departamento e muda o Nível de acesso de um Documento, pela API, com a
 * decisão de produção e os perfis no banco.
 */
describe('Protocolar e editar Documentos (integration)', () => {
  const app = new AppDeDocumentos();
  const pedir = app.pedir.bind(app);
  const { banco } = app;

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.repor());

  const alterar = (id: string, quem: NomeDaPessoa, dados: Record<string, unknown>) =>
    pedir('patch', id, quem).send(dados);

  const novaClasse = (departamentoIds: readonly string[] = []): string => {
    const { id } = banco.inserir(Classe, {
      codigo: '010', nome: 'Contratos', departamentoIds: [...departamentoIds],
    } as Partial<Classe>);
    return id;
  };

  const novoDossie = (dados: Partial<Dossie> = {}): string =>
    banco.inserir(Dossie, {
      nome: 'Dossiê', departamentoId: DONO, nivelAcesso: 'RESTRITO', status: 'ABERTO', classeId: null, temporalidadeId: null,
      arquivoId: null,
      ...dados,
    }).id;

  describe('a permissão × o departamento × o Nível de acesso', () => {
    it.each(CASOS)('should let only the right people alter "$documento", and say so in `acoes`', async (c) => {
      const id = idDoDocumento(c);
      const em = (nomes: readonly string[], nome: string) => nomes.includes(nome);

      for (const nome of NOMES_DAS_PESSOAS.filter((n) => pessoa(n).desativada !== true)) {
        const { body } = await pedir('get', id, nome);
        const editar = await alterar(id, nome, { descricao: 'nova' });
        const nivel = await alterar(id, nome, { destaque: false });
        const esperado = (pode: boolean) => (pode ? 200 : em(c.veem, nome) ? 403 : 404);

        expect({ nome, editar: editar.status, nivel: nivel.status }).toEqual({
          nome,
          editar: esperado(em(quemPode(c, 'EDITAR_DOCUMENTOS'), nome)),
          nivel: esperado(em(c.gerenciamNivel, nome)),
        });
        const acoes = ACOES_NO_DOCUMENTO.filter((acao) => em(quemPode(c, acao), nome));
        if (em(c.veem, nome)) expect({ nome, acoes: body.acoes }).toEqual({ nome, acoes });
        if (editar.status === 200) expect({ nome, acoes: editar.body.acoes }).toEqual({ nome, acoes });
      }
    });

    it('should answer what was done, and log the failure, when the audit record cannot be written', async () => {
      const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      app.auditoria.mockRejectedValueOnce(new Error('banco fora do ar'));

      await alterar(caso('Público'), 'gestor no dono', { nome: 'Novo' }).expect(200);

      expect(erro.mock.calls).toEqual([[expect.stringContaining('banco fora do ar')]]);
      expect(erro.mock.calls).toEqual([[expect.stringContaining('ATUALIZAR_DOCUMENTO')]]);
      erro.mockRestore();
    });

    it('should answer for a hidden Documento exactly what it answers for none', async () => {
      const { body: escondido } = await alterar(caso('Sigiloso'), 'gestor no dono', { nome: 'Novo' }).expect(404);
      const { body: inexistente } = await alterar(INEXISTENTE, 'gestor no dono', { nome: 'Novo' }).expect(404);

      expect(escondido.error).toEqual(inexistente.error);
    });

    it('should change nothing when it refuses', async () => {
      const antes = { ...app.gravado(caso('Restrito')) };

      await alterar(caso('Restrito'), 'consulta no dono', { nome: 'Novo', nivelAcesso: 'PUBLICO' }).expect(403);

      expect(app.gravado(caso('Restrito'))).toEqual(antes);
      expect(app.auditoria).not.toHaveBeenCalled();
    });

    it('should read the perfis at every request, with the same session', async () => {
      await alterar(caso('Restrito'), 'gestor no dono', { nome: 'Primeiro' }).expect(200);

      app.darPerfil('gestor no dono', DONO, ['VISUALIZAR', 'BAIXAR']);

      await alterar(caso('Restrito'), 'gestor no dono', { nome: 'Segundo' }).expect(403);
      expect(app.gravado(caso('Restrito')).nome).toBe('Primeiro');
    });

    it('should ask for both permissions when the pedido changes the data and the level', async () => {
      const dados = { nome: 'Novo', nivelAcesso: 'PUBLICO' };

      await alterar(caso('Restrito'), 'só edita no dono', dados).expect(403);
      await alterar(caso('Restrito'), 'só gerencia o nível no dono', dados).expect(403);
      await alterar(caso('Restrito'), 'gestor no dono', dados).expect(200);
    });
  });

  describe('Nível de acesso e liberações', () => {
    it.each([
      ['raising to Sigiloso', 'Restrito', { nivelAcesso: 'SIGILOSO', fundamento: 'SEGREDO_COMERCIAL', accessUserIds: [idDaPessoa('sem perfil')] }],
      ['opening to everyone', 'Restrito', { nivelAcesso: 'PUBLICO' }],
      ['closing a Público', 'Público', { nivelAcesso: 'RESTRITO', fundamento: 'DADOS_PESSOAIS' }],
      ['sending the same level', 'Restrito', { nivelAcesso: 'RESTRITO' }],
      ['adding a departamento', 'Restrito', { departamentosAdicionais: [{ departamentoId: OUTRO }] }],
      ['taking the departamentos out', 'Restrito, com Leitura no adicional', { departamentosAdicionais: [] }],
      [
        'changing the type of one',
        'Restrito, com Leitura no adicional',
        { departamentosAdicionais: [{ departamentoId: ADICIONAL, tipo: 'EDICAO' }] },
      ],
      ['showing it on the portal', 'Público', { destaque: true }],
      ['changing who downloads it on the portal', 'Público', { exigeCadastro: true }],
      ['taking it off the portal', 'Público', { isActive: false }],
    ])('should ask for "Gerenciar Nível de acesso" for %s', async (_caso, titulo, dados) => {
      const antes = { gravado: { ...app.gravado(caso(titulo)) }, liberacoes: app.liberacoes(caso(titulo)) };

      await alterar(caso(titulo), 'só edita no dono', dados).expect(403);

      expect({ gravado: app.gravado(caso(titulo)), liberacoes: app.liberacoes(caso(titulo)) }).toEqual(antes);
      await alterar(caso(titulo), 'só gerencia o nível no dono', dados).expect(200);
    });

    it('should not let who edits a Sigiloso lower it', async () => {
      const id = caso('Sigiloso');
      const liberadas = app.liberacoes(id).pessoas;
      app.darPerfil('liberada que é gestora no dono', DONO, EDITOR);

      await alterar(id, 'liberada que é gestora no dono', { nivelAcesso: 'RESTRITO', fundamento: 'DADOS_PESSOAIS' }).expect(403);

      expect(app.gravado(id).nivelAcesso).toBe('SIGILOSO');
      expect(app.liberacoes(id).pessoas).toEqual(liberadas);
    });

    it('should keep the Sigiloso closed to who manages the level but cannot open it', async () => {
      const id = caso('Sigiloso');
      const dados = { accessUserIds: [idDaPessoa('gestor no dono')] };

      await alterar(id, 'gestor no dono', dados).expect(404);
      await alterar(id, 'todos os departamentos', dados).expect(404);
      await alterar(id, 'Super Admin', dados).expect(404);

      expect(app.liberacoes(id).pessoas).not.toContain(idDaPessoa('gestor no dono'));
    });

    it('should leave who raised it able to open it, and only the chosen people besides', async () => {
      const id = caso('Restrito');

      await alterar(id, 'gestor no dono', {
        nivelAcesso: 'SIGILOSO',
        fundamento: 'SEGREDO_COMERCIAL',
        accessUserIds: [idDaPessoa('sem perfil')],
      }).expect(200);

      expect(app.liberacoes(id).pessoas.sort()).toEqual([idDaPessoa('sem perfil'), idDaPessoa('gestor no dono')].sort());
      await pedir('get', id, 'gestor no dono').expect(200);
      await pedir('get', id, 'sem perfil').expect(200);
      await pedir('get', id, 'só edita no dono').expect(404);
    });

    describe('for who already opens the Sigilosos of the departamento by perfil', () => {
      const QUEM = 'gestor com sigilosos no dono';
      const eu = idDaPessoa(QUEM);
      const outra = idDaPessoa('sem perfil');

      it.each([
        ['choosing someone else', { accessUserIds: [outra] }, [outra]],
        ['sending themselves too', { accessUserIds: [outra, eu] }, [outra]],
        ['choosing nobody', { accessUserIds: [] }, []],
        ['not saying who', {}, []],
      ])('should not release them on raising the level, %s', async (_caso, dados, pessoas) => {
        const id = caso('Restrito');

        await alterar(id, QUEM, { nivelAcesso: 'SIGILOSO', fundamento: 'SEGREDO_COMERCIAL', ...dados }).expect(200);

        expect(app.liberacoes(id).pessoas).toEqual(pessoas);
        await pedir('get', id, QUEM).expect(200);
      });

      it('should keep the release they already had, and give none on another change', async () => {
        const id = caso('Sigiloso');
        await alterar(id, QUEM, { accessUserIds: [outra] }).expect(200);
        expect(app.liberacoes(id).pessoas).toEqual([outra]);

        banco.inserir(DocumentAccessUser, { documentId: id, usuarioId: eu });
        await alterar(id, QUEM, { accessUserIds: [outra] }).expect(200);
        expect(app.liberacoes(id).pessoas.sort()).toEqual([outra, eu].sort());
      });

      it('should release them when the Documento goes, in the same pedido, where the perfil does not open it', async () => {
        app.darPerfil(QUEM, OUTRO, ['VISUALIZAR', 'PROTOCOLAR']);
        const id = caso('Restrito');

        await alterar(id, QUEM, {
          departamentoId: OUTRO, nivelAcesso: 'SIGILOSO', fundamento: 'SEGREDO_COMERCIAL', accessUserIds: [outra],
        }).expect(200);

        expect(app.liberacoes(id).pessoas.sort()).toEqual([outra, eu].sort());
        await pedir('get', id, QUEM).expect(200);
      });
    });

    it('should still ask for someone when the perfil of who raises it does not open it', async () => {
      const id = caso('Restrito');

      const { body } = await alterar(id, 'gestor no dono', {
        nivelAcesso: 'SIGILOSO', fundamento: 'SEGREDO_COMERCIAL', accessUserIds: [],
      }).expect(400);

      expect(body.error.message).toMatch(/ao menos um usuário/);
      expect(app.gravado(id).nivelAcesso).toBe('RESTRITO');
    });
  });

  describe('departamentos adicionais', () => {
    const EM_LEITURA = 'Restrito, com Leitura no adicional';
    const EM_EDICAO = 'Restrito, com Edição no adicional';

    it.each(['RED', 'GED'] as const)('should let the adicional edit only with Edição, and only what is not of the owner, in %s', async (modo) => {
      app.modoUso = modo;
      const antes = { ...app.gravado(caso(EM_LEITURA)) };
      for (const quem of ['só edita no adicional', 'gestor no adicional', 'vê no dono e é gestora no adicional'] as const) {
        await alterar(caso(EM_LEITURA), quem, { nome: 'Novo' }).expect(403);
        await alterar(caso(EM_EDICAO), quem, { nome: `Por ${quem}`, descricao: 'Nova' }).expect(200);
        expect(app.gravado(caso(EM_EDICAO)).nome).toBe(`Por ${quem}`);
        // O departamento enviado como está não muda nada, e não exige mais nada.
        await alterar(caso(EM_EDICAO), quem, { departamentoId: DONO, nome: 'Outro' }).expect(200);
      }
      expect(app.gravado(caso(EM_LEITURA))).toEqual(antes);

      app.auditoria.mockClear();
      const editado = { ...app.gravado(caso(EM_EDICAO)) };
      app.darPerfil('gestor no adicional', OUTRO, ['VISUALIZAR', 'PROTOCOLAR']);
      for (const dados of [
        { nivelAcesso: 'PUBLICO' },
        { departamentosAdicionais: [] },
        { departamentosAdicionais: [{ departamentoId: ADICIONAL, tipo: 'LEITURA' }] },
        { accessUserIds: [idDaPessoa('sem perfil')] },
        { destaque: true },
        { isActive: false },
        { departamentoId: OUTRO },
        {
          nome: 'Novo', nivelAcesso: 'SIGILOSO', fundamento: 'SEGREDO_COMERCIAL',
          accessUserIds: [idDaPessoa('gestor no adicional')],
        },
      ]) {
        const { status } = await alterar(caso(EM_EDICAO), 'gestor no adicional', dados);
        expect({ dados, status }).toEqual({ dados, status: 403 });
      }
      expect(app.gravado(caso(EM_EDICAO))).toEqual(editado);
      expect(app.liberacoes(caso(EM_EDICAO)).departamentos).toEqual({ [ADICIONAL]: 'EDICAO' });
      expect(app.auditoria).not.toHaveBeenCalled();
    });

    it('should let only who sees the Dossiê take the Documento out of it', async () => {
      const dossieId = novoDossie({ nome: 'Rescisão da diretoria' });
      const daqui = novoDossie({ departamentoId: ADICIONAL });
      const id = caso(EM_EDICAO);
      Object.assign(app.gravado(id), { dossieId });
      const antes = { ...app.gravado(id) };

      for (const dados of [{ dossieId: null }, { dossieId: null, nome: 'Novo' }, { dossieId: daqui }]) {
        const { body } = await alterar(id, 'gestor no adicional', dados).expect(403);
        expect(JSON.stringify(body)).not.toContain('Rescisão');
      }
      expect(app.gravado(id)).toEqual(antes);
      expect(app.auditoria).not.toHaveBeenCalled();

      // O Dossiê enviado como está não tira o Documento de lá.
      await alterar(id, 'gestor no adicional', { dossieId, nome: 'Novo' }).expect(200);
      expect(app.gravado(id)).toMatchObject({ dossieId, nome: 'Novo' });
      await alterar(id, 'vê no dono e é gestora no adicional', { dossieId: null }).expect(200);
      expect(app.gravado(id).dossieId).toBeNull();
    });

    it('should show in the detail each one, by name, with its type', async () => {
      const { body } = await pedir('get', caso(EM_EDICAO), 'só vê no dono').expect(200);

      expect(body.departamentosAdicionais).toEqual([{ departamentoId: ADICIONAL, nome: 'adicional', tipo: 'EDICAO' }]);
    });

    it('should keep in the audit what each one had before and after', async () => {
      const departamentosAdicionais = [{ departamentoId: ADICIONAL, tipo: 'EDICAO' }, { departamentoId: OUTRO }];

      await alterar(caso(EM_LEITURA), 'só gerencia o nível no dono', { departamentosAdicionais }).expect(200);

      expect(app.liberacoes(caso(EM_LEITURA)).departamentos).toEqual({ [ADICIONAL]: 'EDICAO', [OUTRO]: 'LEITURA' });
      expect(app.auditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'ATUALIZAR_DOCUMENTO',
          dadosAnteriores: expect.objectContaining({ departamentosAdicionais: ['adicional: Leitura'] }),
          dadosNovos: expect.objectContaining({ departamentosAdicionais: ['adicional: Edição', 'outro: Leitura'] }),
        }),
      );
    });

    it.each([
      ['only the people', { accessUserIds: [idDaPessoa('sem perfil')] }],
      ['the same level', { nivelAcesso: 'RESTRITO' }],
      ['the portal', { destaque: true }],
      ['the data', { nome: 'Novo' }],
    ])('should stay as they are when the pedido says %s', async (_caso, dados) => {
      await alterar(caso(EM_EDICAO), 'gestor no dono', dados).expect(200);

      expect(app.liberacoes(caso(EM_EDICAO)).departamentos).toEqual({ [ADICIONAL]: 'EDICAO' });
    });

    it('should keep who opens a Sigiloso when the pedido only repeats the level', async () => {
      const id = caso('Sigiloso');
      const { pessoas } = app.liberacoes(id);

      await alterar(id, 'liberada que é gestora no dono', { nivelAcesso: 'SIGILOSO' }).expect(200);

      expect(app.liberacoes(id).pessoas).toEqual(pessoas);
    });

    it.each([
      ['an unknown type', [{ departamentoId: OUTRO, tipo: 'TOTAL' }]],
      ['only the id', [OUTRO]],
      ['nothing in the place of one', [null]],
    ])('should answer 400 and change nothing for %s', async (_caso, departamentosAdicionais) => {
      await alterar(caso(EM_EDICAO), 'gestor no dono', { departamentosAdicionais }).expect(400);

      expect(app.liberacoes(caso(EM_EDICAO)).departamentos).toEqual({ [ADICIONAL]: 'EDICAO' });
    });
  });

  describe('GET /documents/opcoes-de-acesso', () => {
    const opcoes = (quem: NomeDaPessoa, departamentoId?: string, ativo?: string) =>
      pedir('get', `opcoes-de-acesso${departamentoId ? `?departamentoId=${departamentoId}` : ''}`, quem, { ativo });

    it('should offer the active departamentos and people, and who opens the Sigilosos there by perfil', async () => {
      const [outro] = banco.linhas(Department).filter(({ id }) => id === OUTRO);
      outro.isActive = false;

      const { body } = await opcoes('só gerencia o nível no dono', DONO).expect(200);

      expect(body.departamentos.map(({ id }: { id: string }) => id).sort()).toEqual([DONO, ADICIONAL].sort());
      const nomes = (body.pessoas as { nome: string }[]).map(({ nome }) => nome);
      expect(nomes).toContain('sem perfil');
      expect(nomes).not.toContain('desativada');
      expect(Object.keys(body.pessoas[0]).sort()).toEqual(['email', 'id', 'nome']);
      expect((body.abremSigilosos as { nome: string }[]).map(({ nome }) => nome).sort()).toEqual([
        'gestor com sigilosos no dono',
        'sigilosos no dono',
        'sigilosos no dono, sem baixar',
        'todos os departamentos, com sigilosos no dono',
      ]);
    });

    it('should offer the Super Admin only to one', async () => {
      const nomes = async (quem: NomeDaPessoa) =>
        ((await opcoes(quem, DONO).expect(200)).body.pessoas as { nome: string }[]).map(({ nome }) => nome);

      expect(await nomes('todos os departamentos')).not.toContain('Super Admin');
      expect(await nomes('Super Admin')).toContain('Super Admin');
    });

    it('should be only for who manages the level in that departamento', async () => {
      await opcoes('só edita no dono', DONO).expect(403);
      await opcoes('gestor em outro', DONO).expect(403);
      await opcoes('gestor em outro', 'nenhum').expect(400);
      await opcoes('todos os departamentos', DONO).expect(200);
    });

    it('should use the active departamento for a Documento that has none, whose Sigilosos no perfil opens', async () => {
      await opcoes('consulta no dono e gestor em outro', undefined, DONO).expect(403);
      const { body } = await opcoes('consulta no dono e gestor em outro').expect(200);

      expect(body.abremSigilosos).toEqual([]);
    });
  });

  describe('mudar de departamento', () => {
    const mudar = (quem: NomeDaPessoa, id = caso('Restrito'), dados: Record<string, unknown> = {}) =>
      alterar(id, quem, { departamentoId: OUTRO, ...dados });
    const comPerfis = (noDono: readonly CodigoPermissao[], emOutro: readonly CodigoPermissao[]): void => {
      app.darPerfil('gestor no dono', DONO, noDono);
      app.darPerfil('gestor no dono', OUTRO, emOutro);
    };

    it.each([
      ['editing there and protocolando in the new one', EDITOR, ['PROTOCOLAR'], 200],
      ['only editing there', EDITOR, ['VISUALIZAR', 'EDITAR_DOCUMENTOS'], 403],
      ['only protocolando in the new one', ['VISUALIZAR', 'PROTOCOLAR'], ['PROTOCOLAR'], 403],
    ] as const)('should answer to who has %s', async (_caso, noDono, emOutro, status) => {
      comPerfis(noDono, emOutro);

      await mudar('gestor no dono').expect(status);

      expect(app.gravado(caso('Restrito')).departamentoId).toBe(status === 200 ? OUTRO : DONO);
    });

    it('should not let an adicional departamento take the Documento', async () => {
      app.darPerfil('gestor no adicional', ADICIONAL, [...EDITOR, 'PROTOCOLAR']);

      for (const titulo of ['Restrito, com Leitura no adicional', 'Restrito, com Edição no adicional']) {
        await mudar('gestor no adicional', caso(titulo), { departamentoId: ADICIONAL }).expect(403);
        expect(app.gravado(caso(titulo)).departamentoId).toBe(DONO);
      }
    });

    it('should say what the person can still do in it, and keep both departamentos in the audit', async () => {
      comPerfis(EDITOR, ['PROTOCOLAR']);

      const { body } = await mudar('gestor no dono').expect(200);

      expect(body).toMatchObject({ departamentoId: OUTRO, acoes: [] });
      expect(app.auditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          dadosAnteriores: expect.objectContaining({ departamentoId: DONO }),
          dadosNovos: expect.objectContaining({ departamentoId: OUTRO }),
        }),
      );
    });

    it('should refuse a departamento that does not exist, is inactive or is none', async () => {
      const [ativo] = banco.linhas(Department).filter(({ id }) => id === OUTRO);
      ativo.isActive = false;

      await mudar('todos os departamentos').expect(400);
      await mudar('todos os departamentos', caso('Restrito'), { departamentoId: INEXISTENTE }).expect(400);
      await mudar('todos os departamentos', caso('Restrito'), { departamentoId: null }).expect(400);

      expect(app.gravado(caso('Restrito')).departamentoId).toBe(DONO);
    });

    it('should drop the new departamento from the adicionais', async () => {
      const id = caso('Restrito, com Leitura no adicional');

      await mudar('todos os departamentos', id, { departamentoId: ADICIONAL }).expect(200);

      expect(app.liberacoes(id).departamentos).toEqual({});
      expect(app.auditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          dadosAnteriores: expect.objectContaining({ departamentoId: DONO, departamentosAdicionais: ['adicional: Leitura'] }),
          dadosNovos: expect.objectContaining({ departamentoId: ADICIONAL, departamentosAdicionais: [] }),
        }),
      );
    });

    it('should not take a Documento away from its Dossiê, only with it into one of the new departamento', async () => {
      const { id } = app.documento({ id: randomUUID(), dossieId: novoDossie() });
      const la = novoDossie({ departamentoId: OUTRO });

      await mudar('todos os departamentos', id).expect(400);
      await mudar('todos os departamentos', id, { dossieId: novoDossie() }).expect(400);
      expect(app.gravado(id).departamentoId).toBe(DONO);

      await mudar('todos os departamentos', id, { dossieId: la }).expect(200);
      expect(app.gravado(id)).toMatchObject({ departamentoId: OUTRO, dossieId: la });
    });

    it('should refuse a Dossiê of another departamento when the Documento does not move', async () => {
      const la = novoDossie({ departamentoId: OUTRO });

      await alterar(caso('Restrito'), 'todos os departamentos', { dossieId: la }).expect(400);
    });

    it.each([
      ['staying', {}],
      ['moving to another departamento', { departamentoId: ADICIONAL }],
    ])('should say the same of a Dossiê the person does not see and of one that does not exist, %s', async (_caso, dados) => {
      app.darPerfil('gestor no dono', ADICIONAL, ['VISUALIZAR', 'PROTOCOLAR']);
      const id = caso('Restrito');
      const antes = { ...app.gravado(id) };
      const vincular = (dossieId: string) => alterar(id, 'gestor no dono', { ...dados, dossieId }).expect(400);

      const { body: inexistente } = await vincular(INEXISTENTE);
      for (const deLa of [{}, { status: 'ENCERRADO' }, { nivelAcesso: 'SIGILOSO' }] satisfies Partial<Dossie>[]) {
        const { body: escondido } = await vincular(novoDossie({ departamentoId: OUTRO, ...deLa }));
        expect(escondido.error).toEqual(inexistente.error);
      }
      expect(app.gravado(id)).toEqual(antes);
    });

    it('should keep the Classe and its fixed Temporalidade, when the Classe serves the new departamento', async () => {
      const doc = (classeId: string) =>
        app.documento({ id: randomUUID(), classeId, temporalidadeId: null }).id;
      const deTodos = doc(novaClasse());
      const soDaqui = doc(novaClasse([DONO]));

      await mudar('todos os departamentos', deTodos).expect(200);
      await mudar('todos os departamentos', soDaqui).expect(400);

      expect(app.gravado(deTodos)).toMatchObject({ departamentoId: OUTRO, temporalidadeId: null });
      expect(app.gravado(soDaqui).departamentoId).toBe(DONO);
    });

    it('should let the author give the first departamento through the perfil in the active one', async () => {
      const { id } = app.documento({
        id: randomUUID(), departamentoId: null, criadoPor: idDaPessoa('autor gestor em outro'),
      });

      await mudar('autor gestor em outro', id).expect(403);
      app.darPerfil('autor gestor em outro', OUTRO, [...EDITOR, 'PROTOCOLAR']);
      await pedir('patch', id, 'autor gestor em outro', { ativo: null }).send({ departamentoId: OUTRO }).expect(403);
      await mudar('autor gestor em outro', id).expect(200);
    });
  });

  describe('Protocolar', () => {
    const PROTOCOLO = ['VISUALIZAR', 'PROTOCOLAR'] as const;

    const protocolar = (
      quem: NomeDaPessoa,
      campos: Record<string, string | string[]> = { departamentoId: DONO },
      ativo?: string | null,
    ) => {
      app.modoUso = 'RED';
      const pedido = pedir('post', '', quem, ativo === undefined ? {} : { ativo })
        .field('origem', 'NATO_DIGITAL')
        .field('tipoDocumentalId', TIPO_DOCUMENTAL_ID);
      if (campos.nivelAcesso !== 'PUBLICO') pedido.field('fundamento', 'DADOS_PESSOAIS');
      for (const [campo, valor] of Object.entries(campos)) pedido.field(campo, valor);
      return pedido.attach('arquivo', pdf(), { filename: 'conteudo.pdf', contentType: TIPO.PDF });
    };

    it('should ask for "Protocolar" in the departamento, before keeping the Conteúdo', async () => {
      app.darPerfil('gestor no dono', DONO, PROTOCOLO);
      app.darPerfil('gestor em outro', OUTRO, PROTOCOLO);

      await protocolar('só edita no dono').expect(403);
      await protocolar('gestor em outro').expect(403);
      await protocolar('sem perfil').expect(403);
      expect(app.guardar).not.toHaveBeenCalled();

      const { body } = await protocolar('gestor no dono').expect(201);
      expect(body).toMatchObject({ departamentoId: DONO, acoes: [] });
      await protocolar('todos os departamentos').expect(201);
      await protocolar('Super Admin').expect(201);
    });

    it('should ask for the departamento, and not take the active one for it', async () => {
      app.darPerfil('gestor no dono', DONO, [...PROTOCOLO, 'BAIXAR']);

      for (const ativo of [null, DONO, OUTRO]) {
        await protocolar('gestor no dono', {}, ativo).expect(400);
        await protocolar('todos os departamentos', {}, ativo).expect(400);
      }
      expect(app.guardar).not.toHaveBeenCalled();
    });

    it.each([
      ['a Público', { nivelAcesso: 'PUBLICO' }],
      ['a Sigiloso', { nivelAcesso: 'SIGILOSO', 'accessUserIds[]': [idDaPessoa('sem perfil')] }],
      ['another departamento', { 'departamentosAdicionais[0][departamentoId]': OUTRO }],
      ['the portal', { destaque: 'true' }],
      ['a registration on the portal', { exigeCadastro: 'true' }],
    ])('should ask for "Gerenciar Nível de acesso" to choose %s', async (_caso, dados) => {
      app.darPerfil('gestor no dono', DONO, PROTOCOLO);
      const campos = { departamentoId: DONO, ...dados };

      await protocolar('gestor no dono', campos).expect(403);
      expect(app.guardar).not.toHaveBeenCalled();
      await protocolar('gestor no dono', { departamentoId: DONO, nivelAcesso: 'RESTRITO', destaque: 'false' }).expect(201);

      app.darPerfil('gestor no dono', DONO, [...PROTOCOLO, 'GERENCIAR_NIVEL_ACESSO']);
      await protocolar('gestor no dono', campos).expect(201);
    });

    it('should share with each departamento the type chosen, and Leitura when none is, and keep it in the audit', async () => {
      const { body } = await protocolar('todos os departamentos', {
        departamentoId: DONO,
        'departamentosAdicionais[0][departamentoId]': ADICIONAL,
        'departamentosAdicionais[0][tipo]': 'EDICAO',
        'departamentosAdicionais[1][departamentoId]': OUTRO,
      }).expect(201);

      expect(app.liberacoes(body.id).departamentos).toEqual({ [ADICIONAL]: 'EDICAO', [OUTRO]: 'LEITURA' });
      expect(app.auditoria.mock.calls[0][0].dadosNovos.departamentosAdicionais).toEqual([
        'adicional: Edição', 'outro: Leitura',
      ]);
      await protocolar('todos os departamentos', {
        departamentoId: DONO,
        'departamentosAdicionais[0][departamentoId]': ADICIONAL,
        'departamentosAdicionais[0][tipo]': 'TOTAL',
      }).expect(400);
    });

    it('should refuse a Dossiê of another departamento, even to who protocola in both', async () => {
      const dossieId = novoDossie({ departamentoId: OUTRO });

      await protocolar('todos os departamentos', { departamentoId: DONO, dossieId }).expect(400);
      await protocolar('todos os departamentos', { dossieId }).expect(400);
      await protocolar('todos os departamentos', { departamentoId: OUTRO, dossieId }).expect(201);
      expect(app.guardar).toHaveBeenCalledTimes(1);
    });

    it('should say the same of a Dossiê the person does not see and of one that does not exist', async () => {
      app.darPerfil('gestor no dono', DONO, PROTOCOLO);
      const em = (dossieId: string) => protocolar('gestor no dono', { departamentoId: DONO, dossieId }).expect(400);

      const { body: inexistente } = await em(INEXISTENTE);
      for (const deLa of [{}, { status: 'ENCERRADO' }, { nivelAcesso: 'SIGILOSO' }] satisfies Partial<Dossie>[]) {
        const { body: escondido } = await em(novoDossie({ departamentoId: OUTRO, ...deLa }));
        expect(escondido.error).toEqual(inexistente.error);
      }
      expect(app.guardar).not.toHaveBeenCalled();
    });

    it('should answer a repeated envio with the Documento, and not to who lost the permission', async () => {
      app.darPerfil('gestor no dono', DONO, PROTOCOLO);
      const envio = { departamentoId: DONO, envioId: randomUUID() };
      const { body } = await protocolar('gestor no dono', envio).expect(201);

      const { body: repetido } = await protocolar('gestor no dono', envio).expect(201);
      expect(repetido).toMatchObject({ id: body.id, jaRegistrado: true });

      app.darPerfil('gestor no dono', DONO, ['VISUALIZAR']);
      await protocolar('gestor no dono', envio).expect(403);
    });
  });

  describe('adotar a Temporalidade vigente', () => {
    it('should ask for "Editar" in the departamento', async () => {
      const classeId = novaClasse();
      const { id: vigente } = banco.inserir(Temporalidade, {
        classeId, versao: 1, prazoCorrente: 1, prazoIntermediario: 1, unidade: 'ANOS', eventoInicio: 'DATA_DOCUMENTO',
        destinacao: 'ELIMINACAO',
      });
      const { id } = app.documento({ id: randomUUID(), classeId });
      const adotar = (quem: NomeDaPessoa) => pedir('patch', `${id}/adotar-temporalidade-vigente`, quem);

      await adotar('consulta no dono').expect(403);
      await adotar('gestor em outro').expect(404);
      expect(app.gravado(id).temporalidadeId).toBeNull();

      const { body } = await adotar('só edita no dono').expect(200);
      expect(body.acoes).toEqual(['EDITAR_DOCUMENTOS', 'MUDAR_DEPARTAMENTO']);
      expect(app.gravado(id).temporalidadeId).toBe(vigente);
    });
  });
});
