import { readdirSync } from 'fs';
import { join } from 'path';
import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Department, Dossie, UserDepartment } from '@ged/database';
import { RECUSA_DE_DEPARTAMENTO } from '@ged/types';
import { EXIGE_DEPARTAMENTO } from '@/modules/acesso/exige-departamento';
import { AppDeDocumentos, TIPO_DOCUMENTAL_ID, idDoCaso } from '../fakes/app-de-documentos';
import { DEPARTAMENTOS, idDaPessoa, type NomeDaPessoa } from '../fixtures/acesso-aos-documentos';
import { CASOS_DE_ARQUIVO, CASOS_DE_DOSSIE } from '../fixtures/acesso-aos-arquivos-e-dossies';

const { dono: DONO, adicional: ADICIONAL, outro: OUTRO } = DEPARTAMENTOS;
const INEXISTENTE = '99999999-0000-4000-8000-000000000001';
const MODOS = ['RED', 'GED'] as const;

interface Trabalho {
  readonly rota: string;
  readonly soNoGed?: true;
  /** O resto do pedido, válido: na consulta ou, num cadastro, no corpo, com o departamento. */
  readonly corpo?: Readonly<Record<string, string>>;
}

/** Trabalho num departamento: listas, totais, filas, Dashboard e cadastros do Acervo. */
const NO_DEPARTAMENTO: readonly Trabalho[] = [
  { rota: 'GET /documents' },
  { rota: 'GET /documents/indicadores' },
  { rota: 'GET /documents/lixeira' },
  { rota: 'GET /documents/exclusoes-pendentes', soNoGed: true },
  { rota: 'GET /dossies' },
  { rota: 'GET /dossies/indicadores' },
  { rota: 'GET /arquivos' },
  { rota: 'GET /arquivos/indicadores' },
  { rota: 'GET /classificar-documentos/dossies', soNoGed: true },
  { rota: 'GET /classificar-documentos/documentos', soNoGed: true },
  { rota: 'GET /avaliacao', soNoGed: true, corpo: { aba: 'ELIMINACAO' } },
  { rota: 'GET /atos', soNoGed: true, corpo: { tipo: 'TRANSFERENCIA' } },
  { rota: 'GET /atos/itens', soNoGed: true, corpo: { tipo: 'TRANSFERENCIA' } },
  { rota: 'POST /atos', soNoGed: true, corpo: { tipo: 'TRANSFERENCIA' } },
  { rota: 'GET /eliminacao/itens', soNoGed: true },
  { rota: 'GET /eliminacao/listagens', soNoGed: true },
  { rota: 'POST /eliminacao/listagens', soNoGed: true },
  { rota: 'GET /dashboard/summary' },
  { rota: 'POST /documents', corpo: { origem: 'NATO_DIGITAL', tipoDocumentalId: TIPO_DOCUMENTAL_ID } },
  { rota: 'POST /dossies', corpo: { nome: 'Contratos' } },
  { rota: 'POST /arquivos', corpo: { nome: 'Contratos' } },
];

/** Um item, ou itens escolhidos um a um: basta o acesso a ele. */
const DE_ITEM = [
  'GET /documents/:id',
  // O que um item guarda, inclusive o de um departamento inativo.
  'GET /documents/do-dossie/:dossieId',
  'GET /dossies/do-arquivo/:arquivoId',
  'GET /documents/:id/download',
  'PATCH /documents/:id',
  'PATCH /documents/:id/transferir',
  'PATCH /documents/:id/recolher',
  'PATCH /documents/:id/adotar-temporalidade-vigente',
  'DELETE /documents/:id',
  'POST /documents/:id/pedido-exclusao',
  'POST /documents/:id/pedido-exclusao/aprovar',
  'POST /documents/:id/pedido-exclusao/recusar',
  'POST /documents/:id/restaurar',
  // O departamento é o do Documento cujo Nível de acesso se muda.
  'GET /documents/opcoes-de-acesso',
  'GET /dossies/:id',
  'PATCH /dossies/:id',
  'PATCH /dossies/:id/encerrar',
  'PATCH /dossies/:id/reabrir',
  'DELETE /dossies/:id',
  'GET /arquivos/:id',
  'PATCH /arquivos/:id',
  'PATCH /arquivos/:id/encerrar',
  'PATCH /arquivos/:id/reabrir',
  'DELETE /arquivos/:id',
  'POST /classificar-documentos',
  // Cada item responde pelo departamento dono dele.
  'POST /avaliacao',
  'POST /avaliacao/envios',
  'DELETE /avaliacao/envios/:documentId',
  'GET /atos/:id/pdf',
  'GET /eliminacao/listagens/:id',
  'GET /eliminacao/listagens/:id/pdf/:peca',
  'POST /eliminacao/listagens/:id/aprovar',
  'POST /eliminacao/listagens/:id/recusar',
  'POST /eliminacao/listagens/:id/edital',
  'POST /eliminacao/listagens/:id/executar',
  'POST /eliminacao/listagens/:id/cancelar',
];

/** Da instalação inteira, nos controllers do Acervo. */
const DA_INSTALACAO = [
  // Pessoas e departamentos a escolher num formulário, também para um Arquivo de outro departamento.
  'GET /arquivos/responsaveis',
  'GET /arquivos/departamentos',
  // Configurações › Endereçamento.
  'GET /arquivos/no-local/:enderecamentoId',
  // A seleção de departamento, antes de haver um escolhido: percorre os departamentos ativos da própria
  // pessoa, e não recebe departamento no pedido.
  'GET /dashboard/pendencias',
];

/** Os demais controllers não leem nem criam itens do Acervo para as telas de trabalho. */
const FORA_DO_ACERVO = [
  'admin/appearance/portal', 'admin/appearance/system', 'audit-logs', 'auth', 'classes', 'company',
  'company/addresses', 'company/avaliacao', 'company/cnaes', 'company/emails', 'company/phones', 'convites', 'departments', 'enderecamentos',
  'error-logs', 'modo-uso', 'perfis', 'public/appearance', 'public/documents',
  'public/modo-uso', 'subscription', 'system', 'system-settings', 'tipos-documentais', 'users',
  'users/:userId/physical-person',
];

interface RotaDeclarada {
  readonly rota: string;
  readonly base: string;
  readonly exigeDepartamento: boolean;
}

/** Todas as rotas de todos os controllers de `src`, inclusive os que forem criados depois. */
function rotasDeclaradas(): RotaDeclarada[] {
  const src = join(__dirname, '../../src');
  const controllers = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((ficheiro) => ficheiro.endsWith('.controller.ts'))
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    .flatMap((ficheiro) => Object.values(require(join(src, ficheiro)) as Record<string, unknown>))
    .filter((exportado): exportado is Type => typeof exportado === 'function' && Reflect.hasMetadata(PATH_METADATA, exportado));
  return controllers.flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller));
    const metodos: Record<string, object> = controller.prototype;
    return Object.getOwnPropertyNames(metodos).flatMap((nome) => {
      const metodo = nome === 'constructor' ? undefined : metodos[nome];
      const caminho: unknown = metodo && Reflect.getMetadata(PATH_METADATA, metodo);
      if (typeof metodo !== 'function' || typeof caminho !== 'string') return [];
      const verbo = RequestMethod[Number(Reflect.getMetadata(METHOD_METADATA, metodo))];
      return {
        rota: `${verbo} /${[base, caminho].filter((parte) => parte !== '/').join('/')}`,
        base,
        exigeDepartamento: new Reflector().get(EXIGE_DEPARTAMENTO, metodo) === true,
      };
    });
  });
}

describe('O departamento das telas de trabalho, exigido pela API (integration)', () => {
  const declaradas = rotasDeclaradas();
  const doAcervo = declaradas.filter(({ base }) => !FORA_DO_ACERVO.includes(base));

  it('should have every route of the Acervo in one of the tables above', () => {
    expect(doAcervo.map(({ rota }) => rota).sort()).toEqual(
      [...NO_DEPARTAMENTO.map(({ rota }) => rota), ...DE_ITEM, ...DA_INSTALACAO].sort(),
    );
  });

  it('should ask for the departamento in every list, total, queue and cadastro, and nowhere else', () => {
    expect(declaradas.filter((rota) => rota.exigeDepartamento).map(({ rota }) => rota).sort()).toEqual(
      NO_DEPARTAMENTO.map(({ rota }) => rota).sort(),
    );
  });

  describe('em cada rota', () => {
    const app = new AppDeDocumentos();
    const { banco } = app;

    beforeAll(() => app.iniciar());
    afterAll(() => app.encerrar());
    beforeEach(() => app.reporAcervo());

    /** O cabeçalho do Departamento ativo diz sempre um que a pessoa tem: ele não serve no lugar do departamento. */
    function pedir({ rota, corpo }: Trabalho, quem: NomeDaPessoa, departamentoId?: string) {
      const [metodo = '', caminho = ''] = rota.split(' ');
      const informado: Record<string, string> = departamentoId === undefined ? {} : { departamentoId };
      if (metodo === 'GET') {
        return app.pedir('get', `${caminho}?${new URLSearchParams({ ...corpo, ...informado })}`, quem, { ativo: DONO });
      }
      const pedido = app.pedir('post', caminho, quem, { ativo: DONO });
      if (caminho !== '/documents') return pedido.send({ ...corpo, ...informado });
      for (const [campo, valor] of Object.entries({ ...corpo, ...informado })) void pedido.field(campo, valor);
      return pedido.attach('arquivo', Buffer.from('%PDF-1.4\n%%EOF'), { filename: 'a.pdf', contentType: 'application/pdf' });
    }

    const casos = NO_DEPARTAMENTO.flatMap((trabalho) =>
      MODOS.filter((modo) => modo === 'GED' || !trabalho.soNoGed).map((modo) => ({ ...trabalho, modo })),
    );
    const QUEM = ['gestor no dono', 'todos os departamentos', 'Super Admin'] as const;

    const inativar = (id: string) => {
      const departamento = banco.linhas(Department).find((d) => d.id === id);
      if (departamento) departamento.isActive = false;
    };
    const gravados = () => banco.linhas(Dossie).length;

    describe.each(casos)('$rota, no $modo', (trabalho) => {
      beforeEach(() => {
        app.modoUso = trabalho.modo;
      });

      it.each(QUEM)('should answer 400 without the departamento, to %s', async (quem) => {
        for (const departamentoId of [undefined, '', 'financeiro']) {
          const { status, body } = await pedir(trabalho, quem, departamentoId);
          expect({ status, message: body.error?.message }).toEqual({ status: 400, message: 'Informe o departamento' });
        }
        expect(app.consultas).not.toHaveBeenCalled();
        expect(app.dashboard.filtros).toHaveLength(0);
      });

      it.each(QUEM)('should give %s one same 403 for no access, an inactive one and one that does not exist', async (quem) => {
        const antes = gravados();
        inativar(DONO);
        inativar(ADICIONAL);
        banco.inserir(UserDepartment, {
          usuarioId: idDaPessoa('gestor no dono'), departamentoId: ADICIONAL, perfilId: app.perfil('DEPARTAMENTO', ['VISUALIZAR']),
        });

        const recusados = [DONO, ADICIONAL, INEXISTENTE, ...(quem === 'gestor no dono' ? [OUTRO] : [])];
        for (const departamentoId of recusados) {
          const { status, body } = await pedir(trabalho, quem, departamentoId);
          expect({ status, error: body.error }).toEqual({
            status: 403,
            error: {
              code: 'FORBIDDEN',
              statusCode: 403,
              message: 'Você não tem acesso a este departamento',
              details: { recusa: RECUSA_DE_DEPARTAMENTO },
            },
          });
        }
        expect(gravados()).toBe(antes);
        expect(app.guardar).not.toHaveBeenCalled();
        expect(app.consultas).not.toHaveBeenCalled();
        expect(app.dashboard.filtros).toHaveLength(0);
      });

      it('should refuse who has no departamento at all', async () => {
        await pedir(trabalho, 'sem perfil', DONO).expect(403);
        await pedir(trabalho, 'auditor', DONO).expect(403);
      });
    });

    it.each(casos.filter(({ rota }) => rota.startsWith('GET')))(
      'should work in the given departamento, and in no other: $rota, no $modo',
      async (trabalho) => {
        app.modoUso = trabalho.modo;
        for (const quem of QUEM) {
          const { body } = await pedir(trabalho, quem, DONO).expect(200);
          for (const { departamentoId, departamentosAdicionais = [] } of body.data ?? []) {
            expect([departamentoId, ...departamentosAdicionais.map((d: { departamentoId: string }) => d.departamentoId)]).toContain(DONO);
          }
          // Em maiúsculas é o mesmo departamento.
          const emMaiusculas = await pedir(trabalho, quem, DONO.toUpperCase()).expect(200);
          expect(emMaiusculas.body).toEqual(body);
        }

        const pedidos = [...app.consultas.mock.calls.map(([consulta]) => consulta), ...app.dashboard.filtros];
        for (const { departamentoId } of pedidos) expect(departamentoId).toBe(DONO);
      },
    );

    describe('GET /dashboard/pendencias', () => {
      const pendencias = (quem: NomeDaPessoa, extra = '') => app.pedir('get', `/dashboard/pendencias${extra}`, quem);
      const linha = (departamentoId: string, paraClassificar: number | null = 0) => ({
        departamentoId,
        vencidos: 0,
        paraClassificar,
      });

      it('should bring the departamentos of the person, whatever departamento the request names', async () => {
        for (const extra of ['', `?departamentoId=${OUTRO}`]) {
          const { body } = await pendencias('gestor no dono', extra).expect(200);
          expect(body).toEqual([linha(DONO)]);
        }
      });

      it('should bring every active departamento to who accesses all', async () => {
        inativar(ADICIONAL);
        const { body } = await pendencias('todos os departamentos').expect(200);

        expect(body.map((d: { departamentoId: string }) => d.departamentoId).sort()).toEqual([DONO, OUTRO].sort());
      });

      it('should not count the queue for who cannot open it, nor in RED', async () => {
        expect((await pendencias('consulta no dono').expect(200)).body).toEqual([linha(DONO, null)]);

        app.modoUso = 'RED';
        expect((await pendencias('gestor no dono').expect(200)).body).toEqual([linha(DONO, null)]);
      });

      it('should answer 401 without a session', async () => {
        const { status, body } = await app.semSessao('get', '/dashboard/pendencias');

        expect({ status, message: body.error?.message }).toEqual({ status: 401, message: 'Sua sessão expirou. Entre novamente para continuar.' });
      });
    });

    it('should not take the departamento of two', async () => {
      await app.pedir('get', `/documents?departamentoId=${DONO}&departamentoId=${OUTRO}`, 'Super Admin').expect(400);
    });

    // O link direto: nem o departamento, nem o cabeçalho dele, nem a inatividade do dono.
    it.each([
      ['Documento', `/documents/${idDoCaso('Restrito')}`],
      ['Dossiê', `/dossies/${CASOS_DE_DOSSIE[0]?.id}`],
      ['Arquivo', `/arquivos/${CASOS_DE_ARQUIVO[0]?.id}`],
    ])('should open a %s by its link with the access to it only', async (_item, caminho) => {
      for (const quem of QUEM) {
        await app.pedir('get', caminho, quem, { ativo: null }).expect(200);
        await app.pedir('get', caminho, quem, { ativo: OUTRO }).expect(200);
      }
      inativar(DONO);
      for (const quem of QUEM) await app.pedir('get', caminho, quem, { ativo: null }).expect(200);
      await app.pedir('get', caminho, 'consulta em outro', { ativo: OUTRO }).expect(404);
    });
  });
});
