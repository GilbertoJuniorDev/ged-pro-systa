import { randomUUID } from 'crypto';
import {
  Arquivo,
  ArquivoDepartment,
  Department,
  DocumentAccessDepartment,
  Dossie,
  type Document,
} from '@ged/database';
import type { AcaoNoArquivo, DepartamentoAdicionalInput, TipoDeAcesso } from '@ged/types';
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
const ROTULO = { LEITURA: 'Leitura', EDICAO: 'Edição' } as const;

const ativas = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);

function doGabarito(nome: string): string {
  const caso = CASOS_DE_ARQUIVO.find((c) => c.nome === nome);
  if (!caso) throw new Error(`Caso não encontrado: ${nome}`);
  return caso.id;
}
const RESTRITO = doGabarito('Arquivo RESTRITO');
const EM_LEITURA = doGabarito('Arquivo RESTRITO, com LEITURA no adicional');
const EM_EDICAO = doGabarito('Arquivo RESTRITO, com EDICAO no adicional');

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
  const adicionais = (id: string): Record<string, TipoDeAcesso> =>
    Object.fromEntries(
      banco.linhas(ArquivoDepartment).flatMap((l) => (l.arquivoId === id ? [[l.departamentoId, l.tipo]] : [])),
    );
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
      pedir: editar({ departamentosAdicionais: [{ departamentoId: OUTRO }] }),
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

      it.each([
        ['consulta no dono e gestor em outro', EM_EDICAO],
        ['só vê no dono', EM_EDICAO],
        ['consulta no adicional', EM_EDICAO],
        ['gestor no adicional', EM_LEITURA],
        ['vê no dono e é gestora no adicional', EM_LEITURA],
        // Com Edição, o que é só do departamento dono.
        ...(exige.some((acao) => acao !== 'GERENCIAR_ARQUIVOS') ? ([['gestor no adicional', EM_EDICAO]] as const) : []),
      ] as const)(
        'should answer 403 and change nothing for %s, and 404 for who only works elsewhere',
        async (quem, id) => {
          app.modoUso = modo;
          Object.assign(arquivo(id), estado);
          const dossie = { ...dossieEm(id) };
          const antes = { arquivo: { ...arquivo(id) }, adicionais: adicionais(id) };

          await chamar(id, quem).expect(403);
          const { body: escondido } = await chamar(id, 'gestor em outro').expect(404);
          const { body: inexistente } = await chamar(INEXISTENTE, 'gestor em outro').expect(404);

          expect(escondido.error).toEqual(inexistente.error);
          expect({ arquivo: arquivo(id), adicionais: adicionais(id) }).toEqual(antes);
          expect(banco.linhas(Dossie).find((d) => d.id === dossie.id)).toEqual(dossie);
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
      const esperadas: readonly (readonly [NomeDaPessoa, string, readonly string[], string?])[] = [
        ['só vê no dono', EM_EDICAO, []],
        ['só gerencia Arquivos no dono', EM_LEITURA, ['GERENCIAR_ARQUIVOS', 'REMOVER', 'MUDAR_DEPARTAMENTOS']],
        ['consulta no dono e gestor em outro', EM_EDICAO, []],
        // Com Edição, o departamento adicional trabalha no Arquivo; o dono decide quem o vê e se ele fica.
        ['gestor no adicional', EM_EDICAO, ['GERENCIAR_ARQUIVOS'], ADICIONAL],
        ['gestor no adicional', EM_LEITURA, [], ADICIONAL],
        ['Super Admin', EM_LEITURA, TUDO],
      ];
      for (const [nome, qual, acoes, departamento = DONO] of esperadas) {
        const { body: lista } = await pedir('get', `/arquivos?departamentoId=${departamento}`, nome).expect(200);
        const { body: detalhe } = await pedir('get', `/arquivos/${qual}`, nome).expect(200);
        expect(lista.data.find(({ id }: Arquivo) => id === qual).acoes).toEqual(acoes);
        expect(detalhe.acoes).toEqual(acoes);
      }

      const { body: salvo } = await editar({ nome: 'Novo' })(EM_EDICAO, 'gestor no adicional').expect(200);
      expect(salvo).toMatchObject({ nome: 'Novo', acoes: ['GERENCIAR_ARQUIVOS'] });
    });

    it('should count only the Dossiês the person can see', async () => {
      dossieEm(EM_EDICAO, { nivelAcesso: 'SIGILOSO' });
      const contar = async (quem: NomeDaPessoa) =>
        (await pedir('get', `/arquivos/${EM_EDICAO}`, quem).expect(200)).body.dossiesCount;

      expect(await contar('só vê no dono')).toBe(1);
      expect(await contar('gestor no adicional')).toBe(0);
    });
  });

  describe('criar', () => {
    const criar = (quem: NomeDaPessoa, dados: object = {}) =>
      pedir('post', '/arquivos', quem).send({ nome: 'Novo', departamentoId: DONO, ...dados });

    it.each(['RED', 'GED'] as const)('should ask for "Gerenciar Arquivos" in the informed departamento, in %s', async (modo) => {
      app.modoUso = modo;
      const { body } = await criar('só gerencia Arquivos no dono').expect(201);
      expect(body).toMatchObject({ departamentoId: DONO, departamentosAdicionais: [], nivelAcesso: 'RESTRITO' });
      expect(body.acoes).toEqual(['GERENCIAR_ARQUIVOS', 'REMOVER', 'MUDAR_DEPARTAMENTOS']);

      const antes = banco.linhas(Arquivo).length;
      app.auditoria.mockClear();
      await criar('só vê no dono').expect(403);
      await criar('gestor em outro').expect(403);
      await criar('consulta no dono e gestor em outro').expect(403);
      await criar('gestor no dono', { departamentoId: OUTRO }).expect(403);
      await criar('gestor no dono', { departamentoId: INEXISTENTE }).expect(403);
      // Compartilhar com o próprio departamento não basta para criar no de outros.
      await criar('gestor no dono', {
        departamentoId: OUTRO, departamentosAdicionais: [{ departamentoId: DONO, tipo: 'EDICAO' }],
      }).expect(403);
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

  describe('departamentos adicionais', () => {
    const compartilhar = (...departamentosAdicionais: readonly DepartamentoAdicionalInput[]) => editar({ departamentosAdicionais });

    it.each([
      ['with the type of each', { tipo: 'EDICAO' }],
      ['without the type', {}],
    ])('should ask nothing when sent as they are, %s', async (_como, tipo) => {
      const comoEstao = {
        nivelAcesso: 'RESTRITO',
        departamentosAdicionais: [{ departamentoId: ADICIONAL.toUpperCase(), ...tipo }, { departamentoId: DONO }],
      };

      await editar({ nome: 'Novo', ...comoEstao })(EM_EDICAO, 'gestor no adicional').expect(200);
      await editar(comoEstao)(EM_EDICAO, 'só vê no dono').expect(403);

      expect(adicionais(EM_EDICAO)).toEqual({ [ADICIONAL]: 'EDICAO' });
    });

    it.each([
      [EM_LEITURA, 'LEITURA', 'EDICAO'],
      [EM_EDICAO, 'EDICAO', 'LEITURA'],
    ] as const)('should let only the owner change the type of one (%#)', async (id, antes, depois) => {
      const mudar = compartilhar({ departamentoId: ADICIONAL, tipo: depois });

      await mudar(id, 'gestor no adicional').expect(403);
      await mudar(id, 'vê no dono e é gestora no adicional').expect(403);
      expect(adicionais(id)).toEqual({ [ADICIONAL]: antes });
      expect(app.auditoria).not.toHaveBeenCalled();

      const { body } = await mudar(id, 'só gerencia Arquivos no dono').expect(200);
      expect(body.departamentosAdicionais).toEqual([{ departamentoId: ADICIONAL, nome: 'adicional', tipo: depois }]);
      expect(adicionais(id)).toEqual({ [ADICIONAL]: depois });
      expect(app.auditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'ATUALIZAR_ARQUIVO',
          dadosAnteriores: expect.objectContaining({ departamentosAdicionais: [`adicional: ${ROTULO[antes]}`] }),
          dadosNovos: expect.objectContaining({ departamentosAdicionais: [`adicional: ${ROTULO[depois]}`] }),
        }),
      );
    });

    it('should share in Leitura when the type is not informed, on creating and on editing', async () => {
      const criado = await pedir('post', '/arquivos', 'só gerencia Arquivos no dono')
        .send({ nome: 'Novo', departamentoId: DONO, departamentosAdicionais: [{ departamentoId: OUTRO }] })
        .expect(201);
      expect(criado.body.departamentosAdicionais).toEqual([{ departamentoId: OUTRO, nome: 'outro', tipo: 'LEITURA' }]);
      expect(app.auditoria.mock.calls[0][0].dadosNovos.departamentosAdicionais).toEqual(['outro: Leitura']);

      // O que já estava compartilhado mantém o tipo.
      await compartilhar({ departamentoId: ADICIONAL }, { departamentoId: OUTRO })(EM_EDICAO, 'gestor no dono').expect(200);
      expect(adicionais(EM_EDICAO)).toEqual({ [ADICIONAL]: 'EDICAO', [OUTRO]: 'LEITURA' });
    });

    it('should stay as they are when the pedido does not say them', async () => {
      await editar({ nome: 'Novo' })(EM_EDICAO, 'gestor no dono').expect(200);

      expect(adicionais(EM_EDICAO)).toEqual({ [ADICIONAL]: 'EDICAO' });
    });

    it.each([
      ['an unknown type', [{ departamentoId: OUTRO, tipo: 'TOTAL' }]],
      ['a type without departamento', [{ tipo: 'EDICAO' }]],
      ['only the id', [OUTRO]],
      ['nothing in the place of one', [null]],
      ['a list inside the list', [[]]],
      ['one departamento out of a list', { departamentoId: OUTRO }],
      ['a departamento that does not exist', [{ departamentoId: INEXISTENTE }]],
    ])('should answer 400 and change nothing for %s', async (_caso, departamentosAdicionais) => {
      await editar({ departamentosAdicionais })(EM_EDICAO, 'gestor no dono').expect(400);

      expect(adicionais(EM_EDICAO)).toEqual({ [ADICIONAL]: 'EDICAO' });
    });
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

    it('should keep in the audit the departamentos adicionais that a Documento loses on being raised to Sigiloso', async () => {
      const compartilhado = guardar({ id: randomUUID(), nivelAcesso: 'RESTRITO' });
      const soDoDono = app.documento({ id: randomUUID(), dossieId: compartilhado.dossieId });
      banco.inserir(DocumentAccessDepartment, {
        documentId: compartilhado.id, departamentoId: ADICIONAL, tipo: 'EDICAO',
      });

      await editar({ nivelAcesso: 'SIGILOSO' })(RESTRITO, 'gestor no dono').expect(200);

      expect(app.liberacoes(compartilhado.id).departamentos).toEqual({});
      const registro = (id: string) => app.auditoria.mock.calls.map(([linha]) => linha).find((l) => l.entidadeId === id);
      expect(registro(compartilhado.id)).toMatchObject({
        acao: 'ELEVAR_NIVEL_ACESSO_EM_CASCATA',
        dadosAnteriores: { nivelAcesso: 'RESTRITO', departamentosAdicionais: ['adicional: Edição'] },
        dadosNovos: { nivelAcesso: 'SIGILOSO', departamentosAdicionais: [] },
      });
      expect(registro(soDoDono.id).dadosAnteriores).toEqual({ nivelAcesso: 'RESTRITO' });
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
