import { randomUUID } from 'crypto';
import { Arquivo, Classe, Dossie, Temporalidade, type Document } from '@ged/database';
import type { AcaoNoDossie } from '@ged/types';
import { arquivoAberto } from '../fakes/acervo.fakes';
import { AppDeDocumentos } from '../fakes/app-de-documentos';
import { CASOS_DE_DOSSIE } from '../fixtures/acesso-aos-arquivos-e-dossies';
import {
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';

const { dono: DONO, outro: OUTRO } = DEPARTAMENTOS;
const CLASSE = '55555555-5555-4555-8555-555555555555';
const INEXISTENTE = '99999999-0000-4000-8000-000000000001';
const MOTIVO = { motivo: 'Juntada de documentos' };
const GUARDA_ITENS = 'Este Dossiê guarda itens que você não pode excluir';

const ativas = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);

function doNivel(nivel: string): string {
  const caso = CASOS_DE_DOSSIE.find((c) => c.nivel === nivel);
  if (!caso) throw new Error(`Caso não encontrado: ${nivel}`);
  return caso.id;
}
const RESTRITO = doNivel('RESTRITO');

interface Rota {
  readonly nome: string;
  readonly exige: readonly AcaoNoDossie[];
  readonly estado?: Partial<Dossie>;
  readonly pedir: (id: string, quem: NomeDaPessoa) => ReturnType<AppDeDocumentos['pedir']>;
}

/** Quem vê, cria e altera um Dossiê, com a decisão de produção. */
describe('Dossiês conforme o perfil (integration)', () => {
  const app = new AppDeDocumentos();
  const pedir = app.pedir.bind(app);
  const { banco } = app;
  const dossie = (id: string): Dossie => {
    const linha = banco.linhas(Dossie).find((d) => d.id === id);
    if (!linha) throw new Error(`Dossiê não encontrado: ${id}`);
    return linha;
  };
  const guardar = (dados: Partial<Document>, dossieId = RESTRITO): Document => app.documento({ dossieId, ...dados });

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => {
    app.reporAcervo();
    banco.inserir(Classe, { id: CLASSE, codigo: '010', nome: 'Contratos', departamentoIds: [] } as Partial<Classe>);
    banco.inserir(Temporalidade, { id: randomUUID(), classeId: CLASSE, versao: 1 });
  });

  const editar =
    (dados: object): Rota['pedir'] =>
    (id, quem) =>
      pedir('patch', `/dossies/${id}`, quem).send(dados);

  const ROTAS: readonly Rota[] = [
    { nome: 'editar', exige: ['GERENCIAR_DOSSIES'], pedir: editar({ nome: 'Contratos', interessadoNome: 'Maria' }) },
    { nome: 'trocar a Classe', exige: ['CLASSIFICAR'], pedir: editar({ classeId: CLASSE }) },
    {
      nome: 'mudar o Nível de acesso',
      exige: ['GERENCIAR_NIVEL_ACESSO'],
      estado: { nivelAcesso: 'PUBLICO' },
      pedir: editar({ nivelAcesso: 'SIGILOSO' }),
    },
    {
      nome: 'editar e mudar o Nível de acesso',
      exige: ['GERENCIAR_DOSSIES', 'GERENCIAR_NIVEL_ACESSO'],
      estado: { nivelAcesso: 'PUBLICO' },
      pedir: editar({ nome: 'Contratos', nivelAcesso: 'SIGILOSO' }),
    },
    {
      nome: 'encerrar',
      exige: ['GERENCIAR_DOSSIES'],
      pedir: (id, quem) => pedir('patch', `/dossies/${id}/encerrar`, quem),
    },
    {
      nome: 'reabrir',
      exige: ['GERENCIAR_DOSSIES'],
      estado: { status: 'ENCERRADO', dataEncerramento: new Date('2026-06-01') },
      pedir: (id, quem) => pedir('patch', `/dossies/${id}/reabrir`, quem).send(MOTIVO),
    },
    {
      nome: 'remover',
      exige: ['GERENCIAR_DOSSIES'],
      pedir: (id, quem) => pedir('delete', `/dossies/${id}`, quem),
    },
  ];

  describe.each(ROTAS.flatMap((rota) => (['RED', 'GED'] as const).map((modo) => ({ ...rota, modo }))))(
    '$nome, no $modo',
    ({ modo, exige, estado, pedir: chamar }) => {
      it.each(CASOS_DE_DOSSIE)('should be only for who has the permission in the departamento: $nome', async (caso) => {
        const status: Record<string, unknown> = {};
        for (const nome of ativas) {
          app.reporAcervo();
          app.modoUso = modo;
          banco.inserir(Classe, { id: CLASSE, codigo: '010', nome: 'C', departamentoIds: [] } as Partial<Classe>);
          Object.assign(dossie(caso.id), estado);
          const resposta = await chamar(caso.id, nome);
          status[nome] = resposta.status < 300 ? 'pode' : resposta.status;
        }

        const podem = ativas.filter((nome) => exige.every((acao) => caso.podem[acao].includes(nome)));
        expect(status).toEqual(
          Object.fromEntries(ativas.map((nome) => [nome, podem.includes(nome) ? 'pode' : caso.veem.includes(nome) ? 403 : 404])),
        );
      });

      it.each(['consulta no dono e gestor em outro', 'só vê no dono'] as const)(
        'should answer 403 and change nothing for %s, and 404 for who only works elsewhere',
        async (quem) => {
          app.modoUso = modo;
          Object.assign(dossie(RESTRITO), estado);
          const documento = { ...guardar({ nivelAcesso: 'PUBLICO' }) };
          const antes = { ...dossie(RESTRITO) };

          await chamar(RESTRITO, quem).expect(403);
          const { body: escondido } = await chamar(RESTRITO, 'gestor em outro').expect(404);
          const { body: inexistente } = await chamar(INEXISTENTE, 'gestor em outro').expect(404);

          expect(escondido.error).toEqual(inexistente.error);
          expect(dossie(RESTRITO)).toEqual(antes);
          expect(app.gravado(documento.id)).toEqual(documento);
          expect(app.auditoria).not.toHaveBeenCalled();
        },
      );
    },
  );

  describe('ver', () => {
    it.each(CASOS_DE_DOSSIE)('should open to who has a perfil in the departamento, whatever its own level: $nome', async (caso) => {
      const abre: Record<string, unknown> = {};
      for (const nome of ativas) abre[nome] = (await pedir('get', `/dossies/${caso.id}`, nome)).status;

      expect(abre).toEqual(Object.fromEntries(ativas.map((nome) => [nome, caso.veem.includes(nome) ? 200 : 404])));
    });

    it('should tell in the list, in the detail and in what it saves what the person can do in it', async () => {
      const esperadas = {
        'só vê no dono': [],
        'só gerencia Dossiês no dono': ['GERENCIAR_DOSSIES'],
        'consulta no dono e gestor em outro': [],
        'Super Admin': ['GERENCIAR_DOSSIES', 'CLASSIFICAR', 'GERENCIAR_NIVEL_ACESSO'],
      } as const;
      for (const [nome, acoes] of Object.entries(esperadas) as [keyof typeof esperadas, readonly string[]][]) {
        const { body: lista } = await pedir('get', `/dossies?departamentoId=${DONO}`, nome).expect(200);
        const { body: detalhe } = await pedir('get', `/dossies/${RESTRITO}`, nome).expect(200);
        expect(lista.data.map((d: { acoes: string[] }) => d.acoes)).toEqual(CASOS_DE_DOSSIE.map(() => acoes));
        expect(detalhe.acoes).toEqual(acoes);
      }

      const { body: salvo } = await editar({ nome: 'Novo' })(RESTRITO, 'só gerencia Dossiês no dono').expect(200);
      expect(salvo).toMatchObject({ nome: 'Novo', acoes: ['GERENCIAR_DOSSIES'] });
    });

    it('should count only the Documentos the person can open', async () => {
      guardar({ nivelAcesso: 'RESTRITO' });
      guardar({ nivelAcesso: 'SIGILOSO' });
      const contar = async (quem: NomeDaPessoa) =>
        (await pedir('get', `/dossies/${RESTRITO}`, quem).expect(200)).body.documentsCount;

      expect(await contar('gestor no dono')).toBe(1);
      expect(await contar('Super Admin')).toBe(1);
      expect(await contar('sigilosos no dono')).toBe(2);
    });
  });

  describe('criar', () => {
    const criar = (quem: NomeDaPessoa, dados: object = {}) =>
      pedir('post', '/dossies', quem).send({ nome: 'Novo', departamentoId: DONO, classeId: CLASSE, ...dados });

    it.each(['RED', 'GED'] as const)('should ask for "Gerenciar Dossiês" in the informed departamento, in %s', async (modo) => {
      app.modoUso = modo;
      const { body } = await criar('só gerencia Dossiês no dono').expect(201);
      expect(body).toMatchObject({ departamentoId: DONO, nivelAcesso: 'RESTRITO', acoes: ['GERENCIAR_DOSSIES'] });

      const antes = banco.linhas(Dossie).length;
      app.auditoria.mockClear();
      await criar('só vê no dono').expect(403);
      await criar('gestor em outro').expect(403);
      await criar('consulta no dono e gestor em outro').expect(403);
      await criar('gestor no dono', { departamentoId: OUTRO }).expect(403);
      await criar('gestor no dono', { departamentoId: INEXISTENTE }).expect(403);
      expect(banco.linhas(Dossie)).toHaveLength(antes);
      expect(app.auditoria).not.toHaveBeenCalled();
    });

    it('should ask for "Gerenciar Nível de acesso" there for a level other than the default', async () => {
      const antes = banco.linhas(Dossie).length;
      await criar('só gerencia Dossiês no dono', { nivelAcesso: 'SIGILOSO' }).expect(403);
      expect(banco.linhas(Dossie)).toHaveLength(antes);

      await criar('só gerencia Dossiês no dono', { nivelAcesso: 'RESTRITO' }).expect(201);
      await criar('gestor no dono', { nivelAcesso: 'SIGILOSO' }).expect(201);
    });

    it('should say the same of an Arquivo the person does not see and of one that does not exist', async () => {
      const deOutro = banco.inserir(Arquivo, {
        ...arquivoAberto(90), nome: 'De outro', nivelAcesso: 'RESTRITO', departamentoId: OUTRO,
      });

      const { body: escondido } = await criar('gestor no dono', { arquivoId: deOutro.id }).expect(400);
      const { body: inexistente } = await criar('gestor no dono', { arquivoId: INEXISTENTE }).expect(400);
      expect(escondido.error).toEqual(inexistente.error);

      const { body: aoMover } = await editar({ arquivoId: deOutro.id })(RESTRITO, 'gestor no dono').expect(400);
      expect(aoMover.error).toEqual(inexistente.error);
      await criar('Super Admin', { arquivoId: deOutro.id }).expect(400);
      expect(dossie(RESTRITO).arquivoId).toBeNull();
    });
  });

  it('should never move a Dossiê to another departamento', async () => {
    await editar({ departamentoId: OUTRO })(RESTRITO, 'Super Admin').expect(400);
    expect(dossie(RESTRITO).departamentoId).toBe(DONO);
  });

  it('should ask nothing for a Classe and a level sent as they are', async () => {
    Object.assign(dossie(RESTRITO), { classeId: CLASSE });

    await editar({ nome: 'Novo', classeId: CLASSE, nivelAcesso: 'RESTRITO' })(RESTRITO, 'só gerencia Dossiês no dono').expect(200);
    await editar({ classeId: CLASSE, nivelAcesso: 'RESTRITO' })(RESTRITO, 'só vê no dono').expect(403);
  });

  describe('com Documentos que a pessoa não vê', () => {
    it('should raise the level of the whole Dossiê, for who manages the level in its departamento', async () => {
      const publico = guardar({ nivelAcesso: 'PUBLICO' }, doNivel('PUBLICO'));
      const oculto = guardar({ nivelAcesso: 'RESTRITO', departamentoId: OUTRO }, doNivel('PUBLICO'));

      await editar({ nivelAcesso: 'SIGILOSO' })(doNivel('PUBLICO'), 'só gerencia o nível no dono').expect(200);

      expect([publico, oculto].map(({ id }) => app.gravado(id).nivelAcesso)).toEqual(['SIGILOSO', 'SIGILOSO']);
    });

    it.each<[string, Partial<Document>]>([
      ['a Sigiloso', { nivelAcesso: 'SIGILOSO' }],
      ['one of another departamento', { nivelAcesso: 'RESTRITO', departamentoId: OUTRO }],
      ['a Sigiloso in the Lixeira', { nivelAcesso: 'SIGILOSO', excluidoEm: new Date('2026-12-01') }],
      ['one without departamento', { nivelAcesso: 'RESTRITO', departamentoId: null }],
      ['a visible one that left the Fase Corrente', { nivelAcesso: 'PUBLICO', fase: 'INTERMEDIARIA' }],
    ])('should refuse to remove it with the same text, whatever it holds: %s', async (_qual, dados) => {
      const documento = { ...guardar(dados) };

      const { body } = await pedir('delete', `/dossies/${RESTRITO}`, 'gestor no dono').expect(409);

      expect(body.error.message).toBe(GUARDA_ITENS);
      expect(dossie(RESTRITO).id).toBe(RESTRITO);
      expect(app.gravado(documento.id)).toEqual(documento);
      expect(app.auditoria).not.toHaveBeenCalled();
    });

    it('should remove it for who sees all it holds', async () => {
      const { id } = guardar({ nivelAcesso: 'SIGILOSO' });

      await pedir('delete', `/dossies/${RESTRITO}`, 'gestor com sigilosos no dono').expect(204);

      expect(app.gravado(id).dossieId).toBeNull();
      expect(banco.linhas(Dossie).some((d) => d.id === RESTRITO)).toBe(false);
    });

    it('should refuse to reopen without saying why', async () => {
      Object.assign(dossie(RESTRITO), { status: 'ENCERRADO', dataEncerramento: new Date('2026-06-01') });
      guardar({ nivelAcesso: 'SIGILOSO', fase: 'INTERMEDIARIA' });

      const { body } = await pedir('patch', `/dossies/${RESTRITO}/reabrir`, 'gestor no dono').send(MOTIVO).expect(409);

      expect(body.error.message).toBe('Este Dossiê guarda itens que não deixam reabri-lo');
      expect(dossie(RESTRITO).status).toBe('ENCERRADO');
    });
  });

  it('should record in the Auditoria the id of the Dossiê, however it was typed', async () => {
    const id = 'ABCDEF00-0000-4000-8000-000000000001';
    banco.inserir(Dossie, { ...dossie(RESTRITO), id: id.toLowerCase() });

    await pedir('patch', `/dossies/${id}/encerrar`, 'gestor no dono').expect(200);
    await pedir('patch', `/dossies/${id}/reabrir`, 'gestor no dono').send(MOTIVO).expect(200);
    await editar({ nome: 'Novo' })(id, 'gestor no dono').expect(200);
    await pedir('delete', `/dossies/${id}`, 'gestor no dono').expect(204);

    expect(app.auditoria.mock.calls.map(([{ acao, entidadeId, usuarioId }]) => [acao, entidadeId, usuarioId])).toEqual(
      ['ENCERRAR_DOSSIE', 'REABRIR_DOSSIE', 'ATUALIZAR_DOSSIE', 'DELETAR_DOSSIE'].map((acao) => [
        acao, id.toLowerCase(), idDaPessoa('gestor no dono'),
      ]),
    );
  });
});
