import {
  AuditLog,
  Avaliacao,
  Classe,
  Document,
  DocumentAccessUser,
  Dossie,
  Temporalidade,
  User,
  type NivelAcesso,
} from '@ged/database';
import {
  PERMISSOES_DA_EMPRESA,
  type AuditLogDto,
  type PaginatedResult,
  type PermissaoDaEmpresa,
} from '@ged/types';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoDocumento,
  pessoa,
  uuid,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';
import { TIPO, pdf } from '../fixtures/conteudos';
import { AppDeDocumentos, TIPO_DOCUMENTAL_ID, idDoCaso } from '../fakes/app-de-documentos';

/** Tudo o que a Auditoria pode guardar de um Documento, com valores que não aparecem em mais nada. */
const SEGREDOS = {
  nome: 'Sindicancia-Oculta',
  descricao: 'Descricao-Oculta',
  numeroProtocolo: '2099/987654',
  arquivoNome: 'ficheiro-oculto.pdf',
  arquivoChave: 'segredo/chave-oculta.pdf',
  classeId: uuid(90, 1),
  temporalidadeId: uuid(90, 2),
  dossieId: uuid(90, 3),
  acessoUsuarioIds: [uuid(90, 4), uuid(90, 5)],
  departamentosAdicionais: ['Departamento-Oculto: Leitura'],
  motivoExclusao: 'Motivo-Oculto',
  excluidoPor: uuid(90, 6),
  origem: { entidade: 'Dossie', entidadeId: uuid(90, 7) },
} as const;
const VALORES = Object.values(SEGREDOS).flatMap((valor) =>
  typeof valor === 'string' ? [valor] : Array.isArray(valor) ? [...valor] : [SEGREDOS.origem.entidadeId],
);

describe('Auditoria: Documentos Sigilosos (integration)', () => {
  const app = new AppDeDocumentos();
  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.repor());

  const sigiloso = idDoCaso('Sigiloso');
  const autor = idDaPessoa('gestor no dono');

  const registrar = (dados: Partial<AuditLog> = {}): AuditLog =>
    app.registro({
      usuarioId: autor, acao: 'ATUALIZAR_DOCUMENTO', entidade: 'Document', entidadeId: sigiloso,
      ipCliente: '10.0.0.9', userAgent: 'Firefox', dadosAnteriores: { ...SEGREDOS, nome: 'Nome-Anterior' }, dadosNovos: { ...SEGREDOS },
      ...dados,
    });
  // Quem trabalha nos departamentos e consulta a Auditoria: o perfil da empresa vem junto.
  const daEmpresa = (nome: NomeDaPessoa, permissoes: readonly PermissaoDaEmpresa[]): void => {
    const alguem = app.banco.linhas(User).find(({ id }) => id === idDaPessoa(nome));
    if (!alguem) throw new Error(`Pessoa não encontrada: ${nome}`);
    alguem.perfilEmpresaId = app.perfil('EMPRESA', permissoes);
  };
  const darAuditoria = (nome: NomeDaPessoa): void =>
    daEmpresa(nome, [...(pessoa(nome).empresa ?? []), 'CONSULTAR_AUDITORIA']);
  const mudarNivel = (id: string, nivelAcesso: NivelAcesso): void => void Object.assign(app.gravado(id), { nivelAcesso });
  /** Apagado de vez, com as liberações. */
  const apagar = async (id: string): Promise<void> => {
    await app.banco.manager.delete(Document, { id });
    await app.banco.manager.delete(DocumentAccessUser, { documentId: id });
  };
  const consultar = async (quem: NomeDaPessoa, busca = '') => {
    const { status, body, text } = await app.pedir('get', `/audit-logs${busca}`, quem);
    expect(status).toBe(200);
    return { ...(body as PaginatedResult<AuditLogDto>), texto: text };
  };
  /** O único registro, para esta pessoa. */
  const oculto = async (quem: NomeDaPessoa): Promise<boolean> => {
    const { data, texto } = await consultar(quem, '?limit=100');
    const [registro] = data;
    if (!registro) throw new Error('Nenhum registro');
    // Ou tudo, ou nada.
    expect(texto.includes(SEGREDOS.nome)).toBe(!registro.itemSigiloso);
    return registro.itemSigiloso;
  };

  it('should say who, what and when, and nothing of a Sigiloso the person cannot open', async () => {
    const { id, createdAt } = registrar();
    const { data, total, texto } = await consultar('auditor');

    expect({ data, total }).toEqual({
      total: 1,
      data: [
        {
          id, itemSigiloso: true, usuarioId: autor, acao: 'ATUALIZAR_DOCUMENTO', entidade: 'Document', entidadeId: null,
          usuarioNome: 'gestor no dono', pessoaNome: null, ipCliente: '10.0.0.9', userAgent: 'Firefox', dadosAnteriores: null, dadosNovos: null,
          createdAt: createdAt.toISOString(),
        },
      ],
    });
    for (const valor of [...VALORES, 'Nome-Anterior', sigiloso, 'SIGILOSO', 'nivelAcesso']) expect(texto).not.toContain(valor);
  });

  describe('quem consulta', () => {
    it.each(['consulta no dono', 'gestor com sigilosos no dono', 'todos os departamentos'] as const)(
      'should refuse who has no "Consultar Auditoria": %s',
      async (quem) => {
        registrar();
        const { body } = await app.pedir('get', '/audit-logs', quem).expect(403);
        expect(body.error.message).toBe('Você não tem permissão para esta ação');
      },
    );

    it('should not trust the papel in the token, and ask for a session', async () => {
      await app.pedir('get', '/audit-logs', 'sem perfil', { noToken: { superAdmin: true } }).expect(403);
      await app.semSessao('get', '/audit-logs').expect(401);
    });
  });

  const ativas = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);

  describe('de um Documento que existe', () => {
    it.each(CASOS)('should follow who can open it today: $documento', async (caso) => {
      ativas.filter((nome) => nome !== 'Super Admin').forEach(darAuditoria);
      registrar({ entidadeId: idDoDocumento(caso) });

      const ocultos: string[] = [];
      for (const nome of ativas) if (await oculto(nome)) ocultos.push(nome);

      expect(ocultos).toEqual(caso.nivel === 'SIGILOSO' ? ativas.filter((nome) => !caso.veem.includes(nome)) : []);
    });

    it('should hide it from a whole Administrador and from the Super Admin, in the RED and in the GED', async () => {
      daEmpresa('todos os departamentos', PERMISSOES_DA_EMPRESA);
      registrar();
      for (const modo of ['RED', 'GED'] as const) {
        app.modoUso = modo;
        for (const quem of ['todos os departamentos', 'Super Admin', 'auditor'] as const) {
          expect([modo, quem, await oculto(quem)]).toEqual([modo, quem, true]);
        }
      }
    });

    it('should show it once the person is released, or receives "Acessar sigilosos" there, and hide it again after', async () => {
      registrar();
      app.banco.inserir(DocumentAccessUser, { documentId: sigiloso, usuarioId: idDaPessoa('auditor') });
      expect(await oculto('auditor')).toBe(false);
      await app.banco.manager.delete(DocumentAccessUser, { documentId: sigiloso, usuarioId: idDaPessoa('auditor') });
      expect(await oculto('auditor')).toBe(true);

      app.darPerfil('auditor', DEPARTAMENTOS.outro, ['VISUALIZAR', 'ACESSAR_SIGILOSOS']);
      expect(await oculto('auditor')).toBe(true);
      app.darPerfil('auditor', DEPARTAMENTOS.dono, ['VISUALIZAR', 'ACESSAR_SIGILOSOS']);
      expect(await oculto('auditor')).toBe(false);
    });

    it('should hide the records of before it became Sigiloso, whatever they say', async () => {
      const id = idDoCaso('Restrito');
      registrar({ entidadeId: id, nivelAcesso: 'RESTRITO', dadosNovos: { ...SEGREDOS, nivelAcesso: 'PUBLICO' } });
      expect(await oculto('auditor')).toBe(false);
      mudarNivel(id, 'SIGILOSO');
      expect(await oculto('auditor')).toBe(true);
    });

    it.each<[string, Partial<AuditLog>]>([
      ['na coluna', { nivelAcesso: 'SIGILOSO' }],
      ['no valor anterior', { nivelAcesso: 'RESTRITO', dadosAnteriores: { ...SEGREDOS, nivelAcesso: 'SIGILOSO' } }],
      ['no valor novo', { dadosNovos: { ...SEGREDOS, nivelAcesso: 'SIGILOSO' } }],
      ['com o nome antigo', { dadosNovos: { ...SEGREDOS, confidencialidade: 'CONFIDENCIAL' } }],
    ])('should hide what was recorded while it was Sigiloso only from who cannot open it today: %s', async (_onde, dados) => {
      const id = idDoCaso('Restrito');
      darAuditoria('consulta no dono');
      registrar({ entidadeId: id, ...dados });
      expect(await oculto('auditor')).toBe(true);
      expect(await oculto('consulta no dono')).toBe(false);
      expect(await oculto('Super Admin')).toBe(false);
      mudarNivel(id, 'PUBLICO');
      expect(await oculto('auditor')).toBe(false);
    });

    it('should decide by the same rule while it is in the Lixeira', async () => {
      registrar();
      Object.assign(app.gravado(sigiloso), { excluidoEm: new Date('2026-12-01') });
      expect(await oculto('auditor')).toBe(true);
      expect(await oculto('Super Admin')).toBe(true);
    });

    // Versões antigas guardaram o id do endereço, que o Postgres aceita assim.
    it.each([
      ['em maiúsculas', (id: string) => id.toUpperCase()],
      ['sem hífens', (id: string) => id.replaceAll('-', '')],
      ['entre chaves', (id: string) => `{${id}}`],
    ])('should recognize the id %s', async (_forma, escrever) => {
      const id = 'abcdefab-0000-4000-8000-abcdefabcdef';
      app.documento({ id, nivelAcesso: 'SIGILOSO' });
      registrar({ entidadeId: escrever(id), nivelAcesso: 'RESTRITO' });
      expect(await oculto('auditor')).toBe(true);
    });
  });

  describe('de um Documento que não existe mais', () => {
    const quemAbria = 'gestor com sigilosos no dono';

    it.each<[string, Partial<AuditLog>, boolean]>([
      ['Sigiloso na coluna', { nivelAcesso: 'SIGILOSO' }, true],
      ['Restrito na coluna', { nivelAcesso: 'RESTRITO' }, false],
      ['Público na coluna', { nivelAcesso: 'PUBLICO' }, false],
      ['Restrito nos dados', { dadosNovos: { ...SEGREDOS, nivelAcesso: 'RESTRITO' } }, false],
      ['Restrito com o nome antigo', { dadosNovos: { ...SEGREDOS, confidencialidade: 'RESTRITO' } }, false],
      ['Confidencial com o nome antigo', { dadosNovos: { ...SEGREDOS, confidencialidade: 'CONFIDENCIAL' } }, true],
      ['um nível desconhecido', { dadosNovos: { ...SEGREDOS, nivelAcesso: 'ULTRA' } }, true],
      ['nenhum nível', {}, true],
      ['nenhum id', { entidadeId: null, nivelAcesso: 'RESTRITO' }, true],
      ['um id ilegível', { entidadeId: 'abc', nivelAcesso: 'RESTRITO' }, true],
    ])('should follow the level in the record: %s', async (_caso, dados, esperado) => {
      darAuditoria(quemAbria);
      registrar(dados);
      await apagar(sigiloso);
      for (const quem of ['auditor', 'Super Admin', quemAbria] as const) {
        expect([quem, await oculto(quem)]).toEqual([quem, esperado]);
      }
    });

    it('should hide all of its records when any of them says Sigiloso, and none of the others', async () => {
      registrar({ nivelAcesso: 'RESTRITO' });
      const [deOutro, tambemApagado] = [uuid(91, 1), uuid(91, 2)];
      registrar({ entidadeId: deOutro, nivelAcesso: 'RESTRITO' });
      registrar({ entidadeId: tambemApagado, nivelAcesso: 'PUBLICO' });
      // Só uma cascata do Dossiê diz que o primeiro foi Sigiloso.
      registrar({
        acao: 'ELEVAR_NIVEL_ACESSO_EM_CASCATA', dadosAnteriores: { nivelAcesso: 'RESTRITO' }, dadosNovos: { nivelAcesso: 'SIGILOSO' },
      });
      await apagar(sigiloso);

      const { data, texto } = await consultar('Super Admin');
      expect(data.map(({ itemSigiloso, entidadeId }) => [itemSigiloso, entidadeId])).toEqual([
        [true, null],
        [false, tambemApagado],
        [false, deOutro],
        [true, null],
      ]);
      expect(texto).not.toContain(sigiloso);
    });

    it('should join its records, however each one wrote the id', async () => {
      const id = 'abcdefab-0000-4000-8000-abcdefabcdef';
      const formas = [id.toUpperCase(), id.replaceAll('-', ''), id.replaceAll('-', '').toUpperCase(), `{${id}}`];
      for (const forma of formas) {
        await app.banco.manager.delete(AuditLog, {});
        registrar({ entidadeId: forma, nivelAcesso: 'SIGILOSO' });
        registrar({ entidadeId: id, nivelAcesso: 'RESTRITO' });
        const { data } = await consultar('auditor', '?limit=1');
        expect([forma, data.map(({ itemSigiloso }) => itemSigiloso)]).toEqual([forma, [true]]);
      }
    });

    it('should find the record that says Sigiloso on another page', async () => {
      registrar({ nivelAcesso: 'SIGILOSO' });
      registrar({ nivelAcesso: 'RESTRITO' });
      await apagar(sigiloso);
      const { data } = await consultar('auditor', '?limit=1');
      expect(data.map(({ itemSigiloso }) => itemSigiloso)).toEqual([true]);
    });
  });

  it('should not hide the records of a Dossiê or Arquivo by their own level, nor any other', async () => {
    const dados = { dadosNovos: { nome: 'Pessoal', nivelAcesso: 'SIGILOSO' } };
    registrar({ entidade: 'Dossie', entidadeId: uuid(92, 1), ...dados });
    registrar({ entidade: 'Arquivo', entidadeId: uuid(92, 2), ...dados });
    registrar({ entidade: 'User', entidadeId: autor, dadosNovos: { name: 'Bia' } });
    registrar({ entidade: null, entidadeId: null, dadosAnteriores: null, dadosNovos: null });

    const { data } = await consultar('auditor');
    expect(data.map(({ itemSigiloso, dadosNovos }) => [itemSigiloso, dadosNovos])).toEqual([
      [false, null],
      [false, { name: 'Bia' }],
      [false, dados.dadosNovos],
      [false, dados.dadosNovos],
    ]);
  });

  describe('os nomes de quem agiu e da pessoa afetada', () => {
    const nomes = async (quem: NomeDaPessoa = 'auditor') =>
      (await consultar(quem)).data.map(({ usuarioNome, pessoaNome }) => [usuarioNome, pessoaNome]);
    const afetada = idDaPessoa('consulta no dono');

    it('should name both to an Auditor whose only perfil is Auditor, and give no e-mail', async () => {
      registrar({ acao: 'CONCEDER_PERFIL', entidade: 'User', entidadeId: afetada, dadosAnteriores: null, dadosNovos: { perfil: 'Consulta' } });
      registrar({ acao: 'CRIAR_PERFIL', entidade: 'Perfil', entidadeId: uuid(95, 1), dadosAnteriores: null, dadosNovos: null });
      registrar({ usuarioId: null, entidade: null, entidadeId: null, dadosAnteriores: null, dadosNovos: null });

      expect(await nomes()).toEqual([[null, null], ['gestor no dono', null], ['gestor no dono', 'consulta no dono']]);
      expect((await consultar('auditor')).texto).not.toContain('@ged.local');
    });

    it('should keep the last name of a deleted account, on every record of it, and leave it out where none was kept', async () => {
      const [excluida, semNome] = ['abcdefab-0000-4000-8000-abcdefabcdef', uuid(95, 3)];
      const daExcluida = { entidade: 'User', entidadeId: excluida, dadosAnteriores: null, dadosNovos: null };
      registrar({ ...daExcluida, acao: 'CRIAR_USUARIO', dadosNovos: { name: 'Nome Antigo' }, createdAt: new Date('2026-02-01') });
      registrar({ ...daExcluida, acao: 'CONCEDER_PERFIL', entidadeId: excluida.toUpperCase(), createdAt: new Date('2026-02-02') });
      registrar({ ...daExcluida, acao: 'DELETAR_USUARIO', dadosAnteriores: { name: 'Nome Final' }, createdAt: new Date('2026-02-03') });
      registrar({ ...daExcluida, acao: 'CONCEDER_PERFIL', entidadeId: semNome });

      expect((await nomes()).map(([, pessoaNome]) => pessoaNome)).toEqual([null, 'Nome Final', 'Nome Final', 'Nome Final']);
    });

    // O nome guardado num registro de Documento é o dele, e não o de uma pessoa.
    it('should never take a name from the record of a Documento', async () => {
      registrar({ dadosAnteriores: { name: SEGREDOS.nome }, dadosNovos: { name: SEGREDOS.nome } });
      registrar({ entidade: 'User', dadosAnteriores: null, dadosNovos: null });
      expect(await nomes()).toEqual([['gestor no dono', null], ['gestor no dono', null]]);
      expect((await consultar('auditor')).texto).not.toContain(SEGREDOS.nome);
    });
  });

  describe('busca, filtros e totais', () => {
    it('should answer to a hidden value exactly as to one that does not exist', async () => {
      registrar();
      const semHora = ({ body, status }: { body: Record<string, unknown>; status: number }) => {
        const { timestamp: _hora, ...resto } = body;
        return { status, resto };
      };
      const pedir = async (busca: string) => semHora(await app.pedir('get', `/audit-logs?${busca}`, 'auditor'));

      for (const campo of ['acao', 'entidade']) {
        const vazio = await pedir(`${campo}=nada-com-este-nome`);
        expect(vazio).toEqual({ status: 200, resto: { data: [], total: 0, page: 1, limit: 20 } });
        for (const valor of [...VALORES, sigiloso]) {
          expect([valor, await pedir(`${campo}=${encodeURIComponent(valor)}`)]).toEqual([valor, vazio]);
        }
      }
      // Não há filtro por item: o campo é recusado, seja qual for o valor.
      for (const campo of ['entidadeId', 'search', 'nivelAcesso', 'itemSigiloso']) {
        const recusa = await pedir(`${campo}=${uuid(93, 1)}`);
        expect(recusa.status).toBe(400);
        for (const valor of [sigiloso, SEGREDOS.nome]) {
          expect(await pedir(`${campo}=${encodeURIComponent(valor)}`)).toEqual(recusa);
        }
      }
    });

    it('should give the same rows, order and total to who opens the Sigiloso and to who does not', async () => {
      app.banco.inserir(DocumentAccessUser, { documentId: sigiloso, usuarioId: idDaPessoa('Super Admin') });
      for (let i = 0; i < 7; i++) {
        registrar({ entidadeId: i % 2 ? sigiloso : idDoCaso('Restrito'), acao: i % 3 ? 'ATUALIZAR_DOCUMENTO' : 'EXCLUIR_DOCUMENTO' });
      }
      for (const busca of ['?limit=3', '?limit=3&page=2', '?limit=3&page=3', '?acao=EXCLUIR', `?usuarioId=${autor}`, '?entidade=Document&limit=2']) {
        const [ve, naoVe] = [await consultar('Super Admin', busca), await consultar('auditor', busca)];
        expect(naoVe.data.map(({ id }) => id)).toEqual(ve.data.map(({ id }) => id));
        expect([naoVe.total, naoVe.page, naoVe.limit]).toEqual([ve.total, ve.page, ve.limit]);
        expect(ve.data.some(({ itemSigiloso }) => itemSigiloso)).toBe(false);
      }
    });
  });

  // Cada rota que age num Documento, de verdade: o registro diz o nível, e só quem o abre lê o resto.
  describe('o que a API grava', () => {
    const [CLASSE, TEMPORALIDADE, VIGENTE] = [uuid(94, 1), uuid(94, 2), uuid(94, 3)];
    const MOTIVO = { motivo: 'Motivo-Oculto' };
    const QUEM = 'gestor com sigilosos no dono';
    const pedido = (de: NomeDaPessoa): Partial<Document> => ({
      exclusaoSolicitadaEm: new Date('2026-12-01'), exclusaoSolicitadaPor: idDaPessoa(de), motivoExclusaoSolicitada: 'Motivo-Oculto',
    });
    const comPrazo = { classeId: CLASSE, temporalidadeId: TEMPORALIDADE };

    beforeEach(() => {
      darAuditoria(QUEM);
      const temporalidade = {
        classeId: CLASSE, prazoCorrente: 1, prazoIntermediario: 1, unidade: 'ANOS',
        eventoInicio: 'DATA_DOCUMENTO', destinacao: 'GUARDA_PERMANENTE',
      } as const;
      app.banco.inserir(Classe, { id: CLASSE, codigo: '010', nome: 'Contratos', departamentoIds: [] } as Partial<Classe>);
      app.banco.inserir(Temporalidade, { id: TEMPORALIDADE, versao: 1, ...temporalidade });
    });

    const ATOS: readonly (readonly ['RED' | 'GED', string, Partial<Document>, () => ReturnType<AppDeDocumentos['pedir']>])[] = [
      ['RED', 'EXCLUIR_DOCUMENTO', {}, () => app.pedir('delete', sigiloso, QUEM).send(MOTIVO)],
      ['RED', 'RESTAURAR_DOCUMENTO', { excluidoEm: new Date('2026-12-01'), motivoExclusao: 'Motivo-Oculto' }, () => app.pedir('post', `${sigiloso}/restaurar`, QUEM)],
      ['RED', 'ATUALIZAR_DOCUMENTO', {}, () => app.pedir('patch', sigiloso, QUEM).send({ nome: SEGREDOS.nome })],
      ['GED', 'ATUALIZAR_DOCUMENTO', {}, () => app.pedir('patch', sigiloso, QUEM).send({ nome: SEGREDOS.nome })],
      ['GED', 'TRANSFERIR_DOCUMENTO', comPrazo, () => app.pedir('patch', `${sigiloso}/transferir`, QUEM).send({ justificativa: 'Motivo-Oculto' })],
      ['GED', 'RECOLHER_DOCUMENTO', { ...comPrazo, fase: 'INTERMEDIARIA', faseDesde: new Date('2020-01-01'), dataDocumento: new Date('2018-01-01') }, () => {
        app.banco.inserir(Avaliacao, { itemTipo: 'DOCUMENTO', itemId: sigiloso, decisao: 'PERMANENTE', substituidaEm: null });
        return app.pedir('patch', `${sigiloso}/recolher`, QUEM);
      }],
      ['GED', 'SOLICITAR_EXCLUSAO_DOCUMENTO', {}, () => app.pedir('post', `${sigiloso}/pedido-exclusao`, QUEM).send(MOTIVO)],
      ['GED', 'APROVAR_EXCLUSAO_DOCUMENTO', pedido('gestor no dono'), () => app.pedir('post', `${sigiloso}/pedido-exclusao/aprovar`, QUEM)],
      ['GED', 'RECUSAR_EXCLUSAO_DOCUMENTO', pedido('gestor no dono'), () => app.pedir('post', `${sigiloso}/pedido-exclusao/recusar`, QUEM).send(MOTIVO)],
      ['GED', 'CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO', pedido(QUEM), () => app.pedir('post', `${sigiloso}/restaurar`, QUEM)],
      ['GED', 'CLASSIFICAR_DOCUMENTO', {}, () => app.pedir('post', '/classificar-documentos', QUEM).send({ classeId: CLASSE, documentIds: [sigiloso] })],
      ['GED', 'ADOTAR_TEMPORALIDADE_VIGENTE', comPrazo, () => {
        app.banco.inserir(Temporalidade, {
          id: VIGENTE, versao: 2, classeId: CLASSE, prazoCorrente: 2, prazoIntermediario: 1, unidade: 'ANOS',
          eventoInicio: 'DATA_DOCUMENTO', destinacao: 'GUARDA_PERMANENTE',
        });
        return app.pedir('patch', `${sigiloso}/adotar-temporalidade-vigente`, QUEM);
      }],
    ];

    it.each(ATOS)('should say the level, and hide the rest from who cannot open it: %s %s', async (modo, acao, estado, agir) => {
      app.modoUso = modo;
      Object.assign(app.gravado(sigiloso), estado);
      const { status } = await agir();
      expect(status).toBeLessThan(300);

      expect(app.auditoria.mock.calls.map(([dados]) => [dados.acao, dados.nivelAcesso])).toEqual([[acao, 'SIGILOSO']]);
      const { data: [visivel] } = await consultar(QUEM);
      expect(visivel).toMatchObject({ acao, itemSigiloso: false, entidadeId: sigiloso });
      for (const quem of ['auditor', 'Super Admin'] as const) {
        const { data: [registro] } = await consultar(quem);
        expect(registro).toMatchObject({
          acao, itemSigiloso: true, usuarioId: idDaPessoa(QUEM), entidadeId: null, dadosAnteriores: null, dadosNovos: null,
        });
      }
    });

    it('should say the level of a new Documento', async () => {
      app.modoUso = 'RED';
      app.darPerfil(QUEM, DEPARTAMENTOS.dono, ['VISUALIZAR', 'PROTOCOLAR', 'GERENCIAR_NIVEL_ACESSO']);
      const { body } = await app
        .pedir('post', '', QUEM)
        .field('origem', 'NATO_DIGITAL')
        .field('tipoDocumentalId', TIPO_DOCUMENTAL_ID)
        .field('departamentoId', DEPARTAMENTOS.dono)
        .field('nivelAcesso', 'SIGILOSO')
        .field('fundamento', 'SEGREDO_COMERCIAL')
        .field('accessUserIds[]', idDaPessoa(QUEM))
        .field('nome', SEGREDOS.nome)
        .attach('arquivo', pdf(), { filename: SEGREDOS.arquivoNome, contentType: TIPO.PDF })
        .expect(201);

      expect(app.auditoria.mock.calls.map(([dados]) => [dados.acao, dados.nivelAcesso])).toEqual([['CRIAR_DOCUMENTO', 'SIGILOSO']]);
      expect(await oculto(QUEM)).toBe(false);
      const { texto } = await consultar('Super Admin');
      for (const valor of [body.id, SEGREDOS.nome, SEGREDOS.arquivoNome]) expect(texto).not.toContain(valor);
    });

    it('should hide the Documentos of a cascade one by one, and not the Dossiê', async () => {
      const dossieId = uuid(94, 9);
      app.banco.inserir(Dossie, {
        id: dossieId, nome: 'Dossiê', departamentoId: DEPARTAMENTOS.dono, nivelAcesso: 'RESTRITO', status: 'ABERTO',
        classeId: null, temporalidadeId: null, arquivoId: null,
      });
      const [aberto, fechado] = [uuid(94, 10), uuid(94, 11)];
      app.documento({ id: aberto, dossieId });
      app.documento({ id: fechado, dossieId });
      app.banco.inserir(DocumentAccessUser, { documentId: aberto, usuarioId: idDaPessoa('auditor') });

      await app.pedir('patch', `/dossies/${dossieId}`, 'gestor no dono').send({ nivelAcesso: 'SIGILOSO' }).expect(200);

      const { data, total } = await consultar('auditor');
      const doDossie = data.find(({ acao }) => acao === 'ATUALIZAR_DOSSIE');
      expect(doDossie).toMatchObject({ itemSigiloso: false, entidadeId: dossieId });
      expect(JSON.stringify(doDossie)).not.toMatch(new RegExp(`${aberto}|${fechado}`));
      const daCascata = data.filter(({ acao }) => acao === 'ELEVAR_NIVEL_ACESSO_EM_CASCATA');
      expect([total, daCascata.map(({ itemSigiloso, entidadeId }) => [itemSigiloso, entidadeId]).sort()]).toEqual([
        3, [[false, aberto], [true, null]],
      ]);
      expect(app.auditoria.mock.calls.flatMap(([d]) => (d.entidade === 'Document' ? [d.nivelAcesso] : []))).toEqual(['SIGILOSO', 'SIGILOSO']);
    });
  });
});
