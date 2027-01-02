import { randomUUID } from 'crypto';
import { Avaliacao, Classe, DocumentAccessDepartment, Dossie, Temporalidade, type Document } from '@ged/database';
import { ACOES_NO_DOCUMENTO, type AcaoNoDocumento } from '@ged/types';
import { AppDeDocumentos, idDoCaso as caso } from '../fakes/app-de-documentos';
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

const { dono: DONO, outro: OUTRO } = DEPARTAMENTOS;
const CLASSE = '55555555-5555-4555-8555-555555555555';
const TEMPORALIDADE = '66666666-6666-4666-8666-666666666666';
const INEXISTENTE = '99999999-0000-4000-8000-000000000001';
const MOTIVO = { motivo: 'Protocolado por erro' };

/** O Documento como nasce no gabarito: fora da Lixeira, sem pedido, sem Classe, na Fase Corrente. */
const NORMAL: Partial<Document> = {
  excluidoEm: null,
  exclusaoSolicitadaEm: null,
  exclusaoSolicitadaPor: null,
  classeId: null,
  temporalidadeId: null,
  fase: 'CORRENTE',
  faseDesde: new Date('2020-01-01'),
};
const COM_PRAZO: Partial<Document> = { classeId: CLASSE, temporalidadeId: TEMPORALIDADE };
const pedidoDe = (quem: NomeDaPessoa | null): Partial<Document> => ({
  exclusaoSolicitadaEm: new Date('2026-12-01'),
  exclusaoSolicitadaPor: quem && idDaPessoa(quem),
  motivoExclusaoSolicitada: 'Duplicado',
});

interface Rota {
  readonly nome: string;
  readonly permissao: AcaoNoDocumento;
  readonly modos: readonly ('RED' | 'GED')[];
  /** Como o Documento está quando a rota faz sentido. */
  readonly estado: Partial<Document>;
  readonly pedir: (id: string, quem: NomeDaPessoa) => ReturnType<AppDeDocumentos['pedir']>;
}

/** Quem classifica, transfere, recolhe, exclui, decide a exclusão e restaura, com a decisão de produção. */
describe('Gestão documental, exclusão e Lixeira (integration)', () => {
  const app = new AppDeDocumentos();
  const pedir = app.pedir.bind(app);
  const { banco } = app;

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => {
    app.repor();
    banco.inserir(Classe, { id: CLASSE, codigo: '010', nome: 'Contratos', departamentoIds: [] } as Partial<Classe>);
    banco.inserir(Temporalidade, {
      id: TEMPORALIDADE, classeId: CLASSE, versao: 1, prazoCorrente: 1, prazoIntermediario: 1, unidade: 'ANOS',
      eventoInicio: 'DATA_DOCUMENTO', destinacao: 'GUARDA_PERMANENTE',
    });
    // Sem isto ninguém recolhe, seja qual for a permissão.
    for (const c of CASOS) {
      banco.inserir(Avaliacao, { itemTipo: 'DOCUMENTO', itemId: idDoDocumento(c), decisao: 'PERMANENTE', substituidaEm: null });
    }
  });

  const ROTAS: readonly Rota[] = [
    {
      nome: 'excluir', permissao: 'EXCLUIR', modos: ['RED'], estado: {},
      pedir: (id, quem) => pedir('delete', id, quem).send(MOTIVO),
    },
    {
      nome: 'pedir exclusão', permissao: 'EXCLUIR', modos: ['GED'], estado: {},
      pedir: (id, quem) => pedir('post', `${id}/pedido-exclusao`, quem).send(MOTIVO),
    },
    {
      nome: 'aprovar exclusão', permissao: 'APROVAR_EXCLUSAO', modos: ['GED'], estado: pedidoDe(null),
      pedir: (id, quem) => pedir('post', `${id}/pedido-exclusao/aprovar`, quem),
    },
    {
      nome: 'recusar exclusão', permissao: 'APROVAR_EXCLUSAO', modos: ['GED'], estado: pedidoDe(null),
      pedir: (id, quem) => pedir('post', `${id}/pedido-exclusao/recusar`, quem).send(MOTIVO),
    },
    {
      nome: 'restaurar da Lixeira', permissao: 'GERENCIAR_LIXEIRA', modos: ['RED', 'GED'],
      estado: { excluidoEm: new Date('2026-12-01') },
      pedir: (id, quem) => pedir('post', `${id}/restaurar`, quem),
    },
    {
      nome: 'transferir', permissao: 'TRANSFERIR_RECOLHER', modos: ['GED'], estado: COM_PRAZO,
      pedir: (id, quem) => pedir('patch', `${id}/transferir`, quem).send({ justificativa: 'Mudança de prédio' }),
    },
    {
      nome: 'recolher', permissao: 'TRANSFERIR_RECOLHER', modos: ['GED'],
      estado: { ...COM_PRAZO, fase: 'INTERMEDIARIA', faseDesde: new Date('2020-01-01'), dataDocumento: new Date('2018-01-01') },
      pedir: (id, quem) => pedir('patch', `${id}/recolher`, quem),
    },
  ];

  const ativas = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);
  const comDepartamento = [
    'Público',
    'Restrito, com Leitura no adicional',
    'Restrito, com Edição no adicional',
    'Sigiloso, com Edição no adicional e uma pessoa dele liberada',
    'Sigiloso',
    'Restrito sem departamento, de autor gestor no ativo',
  ].map((nome) => {
    const encontrado = CASOS.find(({ documento }) => documento === nome);
    if (!encontrado) throw new Error(`Caso não encontrado: ${nome}`);
    return encontrado;
  });

  describe.each(ROTAS.flatMap((rota) => rota.modos.map((modo) => ({ ...rota, modo }))))(
    '$nome, no $modo',
    ({ modo, permissao, estado, pedir: chamar }) => {
      it.each(comDepartamento)('should be only for who has the permission in the departamento: $documento', async (c) => {
        app.modoUso = modo;
        const id = idDoDocumento(c);
        const status: Record<string, number> = {};
        for (const nome of ativas) {
          Object.assign(app.gravado(id), NORMAL, estado);
          status[nome] = (await chamar(id, nome)).status;
        }

        const podem = quemPode(c, permissao);
        const esperado = ativas.map((nome) => [nome, podem.includes(nome) ? 'pode' : c.veem.includes(nome) ? 403 : 404]);
        expect(ativas.map((nome) => [nome, (status[nome] ?? 0) < 300 ? 'pode' : status[nome]])).toEqual(esperado);
      });

      it('should change nothing when it refuses, and hide what the person does not see', async () => {
        app.modoUso = modo;
        Object.assign(app.gravado(caso('Restrito')), estado);
        Object.assign(app.gravado(caso('Sigiloso')), estado);
        const antes = { ...app.gravado(caso('Restrito')) };

        await chamar(caso('Restrito'), 'consulta no dono').expect(403);
        const { body: escondido } = await chamar(caso('Sigiloso'), 'Super Admin').expect(404);
        const { body: inexistente } = await chamar(INEXISTENTE, 'Super Admin').expect(404);

        expect(escondido.error).toEqual(inexistente.error);
        expect(app.gravado(caso('Restrito'))).toEqual(antes);
        expect(app.auditoria).not.toHaveBeenCalled();
      });

      it.each([
        ['Leitura', 'Restrito, com Leitura no adicional', true],
        ['Edição', 'Restrito, com Edição no adicional', ['EXCLUIR', 'APROVAR_EXCLUSAO'].includes(permissao)],
      ] as const)('should follow the type of the departamento adicional: %s', async (_tipo, titulo, recusa) => {
        app.modoUso = modo;
        const id = caso(titulo);
        Object.assign(app.gravado(id), estado);
        const antes = { ...app.gravado(id) };

        const { status } = await chamar(id, 'gestor no adicional');

        expect(status < 300 ? 'pode' : status).toBe(recusa ? 403 : 'pode');
        if (recusa) expect(app.gravado(id)).toEqual(antes);
        else expect(app.gravado(id)).not.toEqual(antes);
        expect(app.auditoria).toHaveBeenCalledTimes(recusa ? 0 : 1);
      });
    },
  );

  it('should keep exclusão a pedido in the GED, and direct in the RED, even for the Super Admin', async () => {
    for (const { nome, modos, pedir: chamar } of ROTAS.filter(({ modos: [, ...mais] }) => mais.length === 0)) {
      app.modoUso = modos[0] === 'RED' ? 'GED' : 'RED';
      const { status } = await chamar(caso('Restrito'), 'Super Admin');
      expect({ nome, status }).toEqual({ nome, status: 403 });
    }
    expect(app.gravado(caso('Restrito'))).toMatchObject({ excluidoEm: null, exclusaoSolicitadaEm: null });
  });

  it('should not offer, in the RED, what only exists in the GED', async () => {
    const acoes = async () => (await pedir('get', caso('Restrito'), 'Super Admin').expect(200)).body.acoes as string[];
    const noGed = await acoes();
    expect(noGed).toEqual([...ACOES_NO_DOCUMENTO]);

    app.modoUso = 'RED';

    expect(await acoes()).toEqual(noGed.filter((acao) => !['TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO'].includes(acao)));
  });

  describe('o próprio pedido de exclusão', () => {
    it.each(['gestor no dono', 'todos os departamentos', 'Super Admin'] as const)(
      'should be decided by someone else, not by %s, who can only cancel it',
      async (quem) => {
        const id = caso('Restrito');
        await pedir('post', `${id}/pedido-exclusao`, quem).send(MOTIVO).expect(201);

        const { body } = await pedir('get', id, quem).expect(200);
        expect(body.acoes).not.toContain('APROVAR_EXCLUSAO');
        await pedir('post', `${id}/pedido-exclusao/aprovar`, quem).expect(403);
        await pedir('post', `${id}/pedido-exclusao/recusar`, quem).send(MOTIVO).expect(403);
        expect(app.gravado(id)).toMatchObject({ excluidoEm: null, exclusaoSolicitadaPor: idDaPessoa(quem) });

        await pedir('post', `${id}/restaurar`, quem).expect(200);
        expect(app.gravado(id).exclusaoSolicitadaEm).toBeNull();
      },
    );

    it('should be cancelled only by who asked, and only while they may still exclude', async () => {
      const id = caso('Restrito');
      Object.assign(app.gravado(id), pedidoDe('só exclui no dono'));

      await pedir('post', `${id}/restaurar`, 'gestor no dono').expect(403);
      await pedir('post', `${id}/restaurar`, 'só cuida da Lixeira no dono').expect(403);
      app.darPerfil('só exclui no dono', DONO, ['VISUALIZAR', 'GERENCIAR_LIXEIRA']);
      await pedir('post', `${id}/restaurar`, 'só exclui no dono').expect(403);
      app.darPerfil('só exclui no dono', DONO, ['VISUALIZAR', 'EXCLUIR']);
      await pedir('post', `${id}/restaurar`, 'só exclui no dono').expect(200);
    });
  });

  describe.each(['RED', 'GED'] as const)('classificar pela edição, no %s', (modo) => {
    it.each(comDepartamento)('should be only for who has "Classificar" in the departamento: $documento', async (c) => {
      app.modoUso = modo;
      const id = idDoDocumento(c);
      const podem = quemPode(c, 'CLASSIFICAR');
      for (const nome of ativas) {
        Object.assign(app.gravado(id), NORMAL);
        const { status } = await pedir('patch', id, nome).send({ classeId: CLASSE });
        // Sem departamento, a Classe espera o departamento: quem pode recebe 400.
        const aceita = c.departamento === null ? [200, 400] : [200];
        const lido = aceita.includes(status) ? 'pode' : status;
        expect([nome, lido]).toEqual([nome, podem.includes(nome) ? 'pode' : c.veem.includes(nome) ? 403 : 404]);
      }
    });

    it('should ask for "Classificar" to take a Documento out of its Dossiê', async () => {
      app.modoUso = modo;
      const { id: dossieId } = banco.inserir(Dossie, {
        nome: 'Dossiê', departamentoId: DONO, nivelAcesso: 'RESTRITO', status: 'ABERTO', classeId: CLASSE,
        temporalidadeId: null, arquivoId: null,
      });
      const { id } = app.documento({ id: randomUUID(), dossieId, temporalidadeId: TEMPORALIDADE });

      await pedir('patch', id, 'só edita no dono').send({ dossieId: null }).expect(403);
      expect(app.gravado(id).dossieId).toBe(dossieId);
      await pedir('patch', id, 'gestor no dono').send({ dossieId: null }).expect(200);
    });
  });

  describe('classificar em lote', () => {
    const lote = (quem: NomeDaPessoa, itens: { dossieIds?: string[]; documentIds?: string[] }) =>
      pedir('post', '/classificar-documentos', quem).send({ classeId: CLASSE, ...itens });
    const dossie = (departamentoId: string): string =>
      banco.inserir(Dossie, {
        nome: 'Dossiê', departamentoId, nivelAcesso: 'RESTRITO', status: 'ABERTO', classeId: null,
        temporalidadeId: null, arquivoId: null,
      }).id;

    it('should classify what the person may, and say which items were left out', async () => {
      const daqui = dossie(DONO);
      const deLa = dossie(OUTRO);
      const publicoDeLa = app.documento({ id: randomUUID(), departamentoId: OUTRO, nivelAcesso: 'PUBLICO' }).id;

      const { body } = await lote('só classifica no dono', {
        dossieIds: [daqui, deLa],
        documentIds: [caso('Restrito'), caso('Sigiloso'), publicoDeLa],
      }).expect(201);

      expect(body).toMatchObject({ dossiesClassificados: 1, documentosClassificados: 1 });
      expect(body.itensNaoClassificados).toEqual([
        { tipo: 'dossie', id: deLa, motivo: 'Dossiê não encontrado' },
        { tipo: 'documento', id: caso('Sigiloso'), motivo: 'Documento não encontrado' },
        { tipo: 'documento', id: publicoDeLa, motivo: 'Você não tem permissão para classificar este documento' },
      ]);
      expect(app.gravado(caso('Restrito')).classeId).toBe(CLASSE);
      expect([caso('Sigiloso'), publicoDeLa].map((id) => app.gravado(id).classeId)).toEqual([null, null]);
      const auditados = app.auditoria.mock.calls.map(([linha]) => linha.entidadeId);
      expect(auditados.sort()).toEqual([daqui, caso('Restrito')].sort());
    });

    it('should classify through a departamento adicional only with Edição, and never give the first departamento', async () => {
      app.darPerfil('gestor no adicional', DEPARTAMENTOS.adicional, ['VISUALIZAR', 'CLASSIFICAR', 'EDITAR_DOCUMENTOS', 'PROTOCOLAR']);
      const emEdicao = caso('Restrito, com Edição no adicional');
      const emLeitura = caso('Restrito, com Leitura no adicional');
      const semDepartamento = caso('Restrito sem departamento, com Edição no adicional');

      const { body } = await pedir('post', '/classificar-documentos', 'gestor no adicional')
        .send({
          classeId: CLASSE,
          departamentoId: DEPARTAMENTOS.adicional,
          documentIds: [emEdicao, emLeitura, semDepartamento],
        })
        .expect(201);

      expect(body.documentosClassificados).toBe(1);
      expect(body.itensNaoClassificados.map(({ id }: { id: string }) => id)).toEqual([emLeitura, semDepartamento]);
      expect(app.gravado(emEdicao)).toMatchObject({ classeId: CLASSE, departamentoId: DONO });
      expect(app.gravado(semDepartamento)).toMatchObject({ classeId: null, departamentoId: null });
    });

    it('should drop the departamento given to the Documento from its adicionais, and keep it in the audit', async () => {
      const { adicional: ADICIONAL } = DEPARTAMENTOS;
      const id = caso('Restrito sem departamento, com Edição no adicional');
      banco.inserir(DocumentAccessDepartment, { documentId: id, departamentoId: OUTRO, tipo: 'LEITURA' });
      const semAdicionais = app.documento({ id: randomUUID(), departamentoId: null }).id;

      await pedir('post', '/classificar-documentos', 'todos os departamentos')
        .send({ classeId: CLASSE, departamentoId: ADICIONAL, documentIds: [id, semAdicionais, caso('Restrito')] })
        .expect(201);

      expect(app.gravado(id).departamentoId).toBe(ADICIONAL);
      expect(app.liberacoes(id).departamentos).toEqual({ [OUTRO]: 'LEITURA' });
      const registro = (de: string) => app.auditoria.mock.calls.map(([linha]) => linha).find((l) => l.entidadeId === de);
      expect(registro(id)).toMatchObject({
        dadosAnteriores: { departamentoId: null, departamentosAdicionais: ['adicional: Edição', 'outro: Leitura'] },
        dadosNovos: { departamentoId: ADICIONAL, departamentosAdicionais: ['outro: Leitura'] },
      });
      expect(registro(semAdicionais).dadosNovos).not.toHaveProperty('departamentosAdicionais');
    });

    it('should refuse when the person may classify none of them', async () => {
      await lote('só edita no dono', { dossieIds: [dossie(DONO)], documentIds: [caso('Restrito')] }).expect(403);
      await lote('gestor no dono', { documentIds: [caso('Sigiloso')] }).expect(404);

      expect(app.gravado(caso('Restrito')).classeId).toBeNull();
      expect(app.auditoria).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['lixeira', 'GERENCIAR_LIXEIRA'],
    ['exclusoes-pendentes', 'APROVAR_EXCLUSAO'],
    ['/classificar-documentos/documentos', 'CLASSIFICAR'],
    ['/classificar-documentos/dossies', 'CLASSIFICAR'],
  ] as const)('should close %s to who has %s nowhere', async (fila, _permissao) => {
    for (const quem of ['consulta no dono', 'só edita no dono', 'só exclui no dono'] as const) {
      const { body } = await pedir('get', `${fila}?departamentoId=${DONO}`, quem).expect(403);
      expect(body.error.message).toMatch(/^Você não tem permissão/);
    }
  });
});
