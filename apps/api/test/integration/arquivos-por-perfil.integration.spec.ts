import { Arquivo, ArquivoDepartment, Department, Dossie, type Document } from '@ged/database';
import type { AcaoNoArquivo } from '@ged/types';
import { dossieAberto } from '../fakes/acervo.fakes';
import { AppDeDocumentos } from '../fakes/app-de-documentos';
import { CASOS_DE_ARQUIVO } from '../fixtures/acesso-aos-arquivos-e-dossies';
import {
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';

const { dono: DONO, adicional: ADICIONAL, outro: OUTRO } = DEPARTAMENTOS;
const INEXISTENTE = '99999999-0000-4000-8000-000000000001';
const MOTIVO = { motivo: 'Juntada de documentos' };

const ativas = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);

function doGabarito(nome: string): string {
  const caso = CASOS_DE_ARQUIVO.find((c) => c.nome === nome);
  if (!caso) throw new Error(`Caso não encontrado: ${nome}`);
  return caso.id;
}
const RESTRITO = doGabarito('Arquivo RESTRITO');
const COMPARTILHADO = doGabarito('Arquivo RESTRITO com departamento adicional');

interface Rota {
  readonly nome: string;
  readonly exige: readonly AcaoNoArquivo[];
  readonly estado?: Partial<Arquivo>;
  readonly pedir: (id: string, quem: NomeDaPessoa) => ReturnType<AppDeDocumentos['pedir']>;
}

/** Quem vê, cria e altera um Arquivo, com a decisão de produção. */
describe('Arquivos conforme o perfil (integration)', () => {
  const app = new AppDeDocumentos();
  const pedir = app.pedir.bind(app);
  const { banco } = app;
  const arquivo = (id: string): Arquivo => {
    const linha = banco.linhas(Arquivo).find((a) => a.id === id);
    if (!linha) throw new Error(`Arquivo não encontrado: ${id}`);
    return linha;
  };
  const adicionais = (id: string): string[] =>
    banco.linhas(ArquivoDepartment).flatMap((l) => (l.arquivoId === id ? [l.departamentoId] : []));
  const dossieEm = (arquivoId: string, dados: Partial<Dossie> = {}): Dossie =>
    banco.inserir(Dossie, {
      ...dossieAberto, nome: 'Dossiê', nivelAcesso: 'PUBLICO', departamentoId: DONO, arquivoId, ...dados,
    });

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.reporAcervo());

  const editar =
    (dados: object): Rota['pedir'] =>
    (id, quem) =>
      pedir('patch', `/arquivos/${id}`, quem).send(dados);

  const ROTAS: readonly Rota[] = [
    { nome: 'editar', exige: ['GERENCIAR_ARQUIVOS'], pedir: editar({ nome: 'Contratos', suporte: 'DIGITAL' }) },
    {
      nome: 'mudar os departamentos adicionais',
      exige: ['MUDAR_DEPARTAMENTOS'],
      pedir: editar({ departamentoIds: [OUTRO] }),
    },
    {
      nome: 'mudar o Nível de acesso',
      exige: ['GERENCIAR_NIVEL_ACESSO'],
      estado: { nivelAcesso: 'PUBLICO' },
      pedir: editar({ nivelAcesso: 'SIGILOSO' }),
    },
    {
      nome: 'editar e mudar o Nível de acesso',
      exige: ['GERENCIAR_ARQUIVOS', 'GERENCIAR_NIVEL_ACESSO'],
      estado: { nivelAcesso: 'PUBLICO' },
      pedir: editar({ nome: 'Contratos', nivelAcesso: 'SIGILOSO' }),
    },
    {
      nome: 'encerrar',
      exige: ['GERENCIAR_ARQUIVOS'],
      pedir: (id, quem) => pedir('patch', `/arquivos/${id}/encerrar`, quem),
    },
    {
      nome: 'reabrir',
      exige: ['GERENCIAR_ARQUIVOS'],
      estado: { status: 'ENCERRADO', dataEncerramento: new Date('2026-06-01') },
      pedir: (id, quem) => pedir('patch', `/arquivos/${id}/reabrir`, quem).send(MOTIVO),
    },
    { nome: 'remover', exige: ['REMOVER'], pedir: (id, quem) => pedir('delete', `/arquivos/${id}`, quem) },
  ];

  describe.each(ROTAS.flatMap((rota) => (['RED', 'GED'] as const).map((modo) => ({ ...rota, modo }))))(
    '$nome, no $modo',
    ({ modo, exige, estado, pedir: chamar }) => {
      it.each(CASOS_DE_ARQUIVO)('should be only for who has the permission in the departamento: $nome', async (caso) => {
        const status: Record<string, unknown> = {};
        for (const nome of ativas) {
          app.reporAcervo();
          app.modoUso = modo;
          Object.assign(arquivo(caso.id), estado);
          const resposta = await chamar(caso.id, nome);
          status[nome] = resposta.status < 300 ? 'pode' : resposta.status;
        }

        const podem = ativas.filter((nome) => exige.every((acao) => caso.podem[acao].includes(nome)));
        expect(status).toEqual(
          Object.fromEntries(ativas.map((nome) => [nome, podem.includes(nome) ? 'pode' : caso.veem.includes(nome) ? 403 : 404])),
        );
      });

      it.each(['consulta no dono e gestor em outro', 'só vê no dono', 'consulta no adicional'] as const)(
        'should answer 403 and change nothing for %s, and 404 for who only works elsewhere',
        async (quem) => {
          app.modoUso = modo;
          Object.assign(arquivo(COMPARTILHADO), estado);
          const dossie = { ...dossieEm(COMPARTILHADO) };
          const antes = { ...arquivo(COMPARTILHADO) };

          await chamar(COMPARTILHADO, quem).expect(403);
          const { body: escondido } = await chamar(COMPARTILHADO, 'gestor em outro').expect(404);
          const { body: inexistente } = await chamar(INEXISTENTE, 'gestor em outro').expect(404);

          expect(escondido.error).toEqual(inexistente.error);
          expect(arquivo(COMPARTILHADO)).toEqual(antes);
          expect(adicionais(COMPARTILHADO)).toEqual([ADICIONAL]);
          expect(banco.linhas(Dossie).find(({ id }) => id === dossie.id)).toEqual(dossie);
          expect(app.auditoria).not.toHaveBeenCalled();
        },
      );
    },
  );

  describe('ver', () => {
    it.each(CASOS_DE_ARQUIVO)('should open to who has a perfil in one of its departamentos, whatever its own level: $nome', async (caso) => {
      const abre: Record<string, unknown> = {};
      for (const nome of ativas) abre[nome] = (await pedir('get', `/arquivos/${caso.id}`, nome)).status;

      expect(abre).toEqual(Object.fromEntries(ativas.map((nome) => [nome, caso.veem.includes(nome) ? 200 : 404])));
    });

    it('should tell in the list, in the detail and in what it saves what the person can do in it', async () => {
      const TUDO = ['GERENCIAR_ARQUIVOS', 'REMOVER', 'MUDAR_DEPARTAMENTOS', 'GERENCIAR_NIVEL_ACESSO'];
      const esperadas: readonly (readonly [NomeDaPessoa, readonly string[]])[] = [
        ['só vê no dono', []],
        ['só gerencia Arquivos no dono', ['GERENCIAR_ARQUIVOS', 'REMOVER', 'MUDAR_DEPARTAMENTOS']],
        ['consulta no dono e gestor em outro', []],
        // O departamento adicional trabalha no Arquivo; o dono decide quem o vê e se ele fica.
        ['gestor no adicional', ['GERENCIAR_ARQUIVOS']],
        ['Super Admin', TUDO],
      ];
      for (const [nome, acoes] of esperadas) {
        const { body: lista } = await pedir('get', '/arquivos', nome).expect(200);
        const { body: detalhe } = await pedir('get', `/arquivos/${COMPARTILHADO}`, nome).expect(200);
        expect(lista.data.find(({ id }: Arquivo) => id === COMPARTILHADO).acoes).toEqual(acoes);
        expect(detalhe.acoes).toEqual(acoes);
      }

      const { body: salvo } = await editar({ nome: 'Novo' })(COMPARTILHADO, 'gestor no adicional').expect(200);
      expect(salvo).toMatchObject({ nome: 'Novo', acoes: ['GERENCIAR_ARQUIVOS'] });
    });

    it('should count only the Dossiês the person can see', async () => {
      dossieEm(COMPARTILHADO, { nivelAcesso: 'SIGILOSO' });
      const contar = async (quem: NomeDaPessoa) =>
        (await pedir('get', `/arquivos/${COMPARTILHADO}`, quem).expect(200)).body.dossiesCount;

      expect(await contar('só vê no dono')).toBe(1);
      expect(await contar('gestor no adicional')).toBe(0);
    });
  });

  describe('criar', () => {
    const criar = (quem: NomeDaPessoa, dados: object = {}) =>
      pedir('post', '/arquivos', quem).send({ nome: 'Novo', departamentoId: DONO, ...dados });

    it.each(['RED', 'GED'] as const)('should ask for "Gerenciar Arquivos" in the informed departamento, in %s', async (modo) => {
      app.modoUso = modo;
      const { body } = await criar('só gerencia Arquivos no dono', { departamentoIds: [OUTRO] }).expect(201);
      expect(body).toMatchObject({ departamentoId: DONO, departamentoIds: [OUTRO], nivelAcesso: 'RESTRITO' });
      expect(body.acoes).toEqual(['GERENCIAR_ARQUIVOS', 'REMOVER', 'MUDAR_DEPARTAMENTOS']);

      const antes = banco.linhas(Arquivo).length;
      app.auditoria.mockClear();
      await criar('só vê no dono').expect(403);
      await criar('gestor em outro').expect(403);
      await criar('consulta no dono e gestor em outro').expect(403);
      await criar('gestor no dono', { departamentoId: OUTRO }).expect(403);
      await criar('gestor no dono', { departamentoId: INEXISTENTE }).expect(403);
      // Compartilhar com o próprio departamento não basta para criar no de outros.
      await criar('gestor no dono', { departamentoId: OUTRO, departamentoIds: [DONO] }).expect(403);
      expect(banco.linhas(Arquivo)).toHaveLength(antes);
      expect(app.auditoria).not.toHaveBeenCalled();
    });

    it('should ask for "Gerenciar Nível de acesso" there for a level other than the default', async () => {
      const antes = banco.linhas(Arquivo).length;
      await criar('só gerencia Arquivos no dono', { nivelAcesso: 'PUBLICO' }).expect(403);
      expect(banco.linhas(Arquivo)).toHaveLength(antes);

      await criar('só gerencia Arquivos no dono', { nivelAcesso: 'RESTRITO' }).expect(201);
      await criar('gestor no dono', { nivelAcesso: 'PUBLICO' }).expect(201);
    });
  });

  it('should never move an Arquivo to another departamento', async () => {
    await editar({ departamentoId: OUTRO })(RESTRITO, 'Super Admin').expect(400);
    expect(arquivo(RESTRITO).departamentoId).toBe(DONO);
  });

  it('should ask nothing for a level and departamentos sent as they are', async () => {
    const comoEstao = { nivelAcesso: 'RESTRITO', departamentoIds: [ADICIONAL.toUpperCase(), DONO] };

    await editar({ nome: 'Novo', ...comoEstao })(COMPARTILHADO, 'gestor no adicional').expect(200);
    await editar(comoEstao)(COMPARTILHADO, 'só vê no dono').expect(403);

    expect(adicionais(COMPARTILHADO)).toEqual([ADICIONAL]);
  });

  describe('opções dos formulários', () => {
    it.each(['responsaveis', 'departamentos'])('should open %s to who manages the Arquivos of some departamento', async (opcoes) => {
      await pedir('get', `/arquivos/${opcoes}`, 'só vê no dono').expect(403);
      await pedir('get', `/arquivos/${opcoes}`, 'só gerencia Dossiês no dono').expect(403);
    });

    it('should offer every active departamento to share with, only by name', async () => {
      const inativo = banco.linhas(Department).find(({ id }) => id === OUTRO);
      if (inativo) inativo.isActive = false;

      const { body } = await pedir('get', '/arquivos/departamentos', 'só gerencia Arquivos no dono').expect(200);

      expect(body).toEqual([{ id: DONO, nome: 'dono' }, { id: ADICIONAL, nome: 'adicional' }]);
    });
  });

  describe('com Documentos que a pessoa não vê', () => {
    const guardar = (dados: Partial<Document>) =>
      app.documento({ dossieId: dossieEm(RESTRITO).id, nivelAcesso: 'SIGILOSO', ...dados });

    it('should raise the level of all it holds, for who manages the level in its departamento', async () => {
      const documento = guardar({ nivelAcesso: 'RESTRITO', departamentoId: OUTRO });

      await editar({ nivelAcesso: 'SIGILOSO' })(RESTRITO, 'só gerencia o nível no dono').expect(200);

      expect(app.gravado(documento.id).nivelAcesso).toBe('SIGILOSO');
      expect(banco.linhas(Dossie).find(({ id }) => id === documento.dossieId)?.nivelAcesso).toBe('SIGILOSO');
    });

    it('should refuse to remove it without saying what it holds', async () => {
      guardar({});

      const { body } = await pedir('delete', `/arquivos/${RESTRITO}`, 'gestor no dono').expect(409);

      expect(body.error.message).toBe('Este Arquivo guarda itens que você não pode excluir');
      expect(arquivo(RESTRITO).id).toBe(RESTRITO);
      expect(app.auditoria).not.toHaveBeenCalled();
    });

    it('should ask to take the Dossiês out first when the person sees all it holds', async () => {
      guardar({ nivelAcesso: 'PUBLICO' });

      const { body } = await pedir('delete', `/arquivos/${RESTRITO}`, 'gestor no dono').expect(409);

      expect(body.error.message).toBe('Este Arquivo tem Dossiês. Mova ou remova os Dossiês antes.');
    });

    it('should refuse to reopen without saying why', async () => {
      Object.assign(arquivo(RESTRITO), { status: 'ENCERRADO', dataEncerramento: new Date('2026-06-01') });
      guardar({ fase: 'INTERMEDIARIA' });

      const { body } = await pedir('patch', `/arquivos/${RESTRITO}/reabrir`, 'gestor no dono').send(MOTIVO).expect(409);

      expect(body.error.message).toBe('Este Arquivo guarda itens que não deixam reabri-lo');
      expect(arquivo(RESTRITO).status).toBe('ENCERRADO');
    });
  });

  it('should record in the Auditoria the id of the Arquivo, however it was typed', async () => {
    const id = 'ABCDEF00-0000-4000-8000-000000000002';
    banco.inserir(Arquivo, { ...arquivo(RESTRITO), id: id.toLowerCase() });

    await pedir('patch', `/arquivos/${id}/encerrar`, 'gestor no dono').expect(200);
    await pedir('patch', `/arquivos/${id}/reabrir`, 'gestor no dono').send(MOTIVO).expect(200);
    await editar({ nome: 'Novo' })(id, 'gestor no dono').expect(200);
    await pedir('delete', `/arquivos/${id}`, 'gestor no dono').expect(204);

    expect(app.auditoria.mock.calls.map(([{ acao, entidadeId, usuarioId }]) => [acao, entidadeId, usuarioId])).toEqual(
      ['ENCERRAR_ARQUIVO', 'REABRIR_ARQUIVO', 'ATUALIZAR_ARQUIVO', 'REMOVER_ARQUIVO'].map((acao) => [
        acao, id.toLowerCase(), idDaPessoa('gestor no dono'),
      ]),
    );
  });
});
