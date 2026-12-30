import { Department, DocumentAccessUser, UserDepartment } from '@ged/database';
import { AppDeDocumentos, idDoCaso as caso } from '../fakes/app-de-documentos';
import { CASOS, DEPARTAMENTOS, NOMES_DAS_PESSOAS, idDaPessoa, idDoDocumento, pessoa } from '../fixtures/acesso-aos-documentos';

const INEXISTENTE = '99999999-0000-4000-8000-000000000001';

/**
 * Quem abre e quem baixa um Documento pela API: o gabarito da spec #79 com a decisão de produção e os
 * perfis no banco. Listas e totais são SQL e se provam em `test/db/acesso-aos-documentos.db-spec.ts`; quem
 * altera, em `documentos-protocolar-e-editar.integration.spec.ts`.
 */
describe('Ver e baixar Documentos (integration)', () => {
  const app = new AppDeDocumentos();
  const pedir = app.pedir.bind(app);
  const { banco } = app;

  beforeAll(() => app.iniciar());
  afterAll(() => app.encerrar());
  beforeEach(() => app.repor());

  it.each(CASOS)('should open and download "$documento" only for the right people', async (c) => {
    const id = idDoDocumento(c);
    const veem: readonly string[] = c.veem;
    const baixam: readonly string[] = c.baixam;

    for (const nome of NOMES_DAS_PESSOAS.filter((n) => pessoa(n).desativada !== true)) {
      const detalhe = await pedir('get', id, nome);
      const download = await pedir('get', `${id}/download`, nome);

      expect({ nome, detalhe: detalhe.status, download: download.status }).toEqual({
        nome,
        detalhe: veem.includes(nome) ? 200 : 404,
        download: baixam.includes(nome) ? 200 : veem.includes(nome) ? 403 : 404,
      });
      if (detalhe.status === 200) {
        // É o que a tela usa para mostrar o botão Baixar.
        expect({ nome, baixa: detalhe.body.acoes.includes('BAIXAR') }).toEqual({ nome, baixa: baixam.includes(nome) });
      }
    }
  });

  it.each(['', '/download'])('should answer for a hidden document exactly what it answers for none (GET :id%s)', async (rota) => {
    const { body: escondido } = await pedir('get', `${caso('Sigiloso')}${rota}`, 'todos os departamentos').expect(404);
    const { body: inexistente } = await pedir('get', `${INEXISTENTE}${rota}`, 'todos os departamentos').expect(404);

    expect(escondido.error).toEqual(inexistente.error);
    expect(JSON.stringify(escondido)).not.toContain('segredo');
  });

  it('should never tell the address of the Conteúdo', async () => {
    const { text } = await pedir('get', caso('Sigiloso'), 'liberada que consulta no dono').expect(200);

    expect(text).not.toContain('segredo');
  });

  it('should read the perfis at every request: what changes counts at once, with the same token', async () => {
    const id = caso('Restrito');
    const abrir = () => pedir('get', id, 'consulta no dono');
    const baixar = () => pedir('get', `${id}/download`, 'consulta no dono');
    await baixar().expect(200);

    app.darPerfil('consulta no dono', DEPARTAMENTOS.dono, ['VISUALIZAR']);
    await baixar().expect(403);
    await abrir().expect(200);

    await banco.manager.delete(UserDepartment, { usuarioId: idDaPessoa('consulta no dono') });
    await abrir().expect(404);
    await baixar().expect(404);
  });

  it('should stop opening a Sigiloso as soon as the liberação is taken back', async () => {
    const abrir = () => pedir('get', caso('Sigiloso'), 'liberada sem perfil');
    await abrir().expect(200);

    await banco.manager.delete(DocumentAccessUser, { usuarioId: idDaPessoa('liberada sem perfil') });

    await abrir().expect(404);
  });

  it('should not trust the papel written in the token', async () => {
    await pedir('get', caso('Restrito'), 'sem perfil', { noToken: { superAdmin: true } }).expect(404);
    await pedir('get', caso('Sigiloso'), 'sem perfil', { noToken: { superAdmin: true } }).expect(404);
  });

  describe('sem departamento, com o Departamento ativo que a tela informa', () => {
    const id = caso('Restrito sem departamento, de autor gestor no ativo');
    const baixar = (ativo: string | null) =>
      pedir('get', `${id}/download`, 'autor gestor em outro', { ativo }).then(({ status }) => status);

    it('should let the author download only with an active departamento where they have a perfil', async () => {
      expect(await baixar(DEPARTAMENTOS.outro)).toBe(200);
      expect(await baixar(DEPARTAMENTOS.outro.toUpperCase())).toBe(200);
      for (const recusado of [null, DEPARTAMENTOS.dono, INEXISTENTE, 'não é um id']) {
        expect({ recusado, status: await baixar(recusado && encodeURIComponent(recusado)) }).toEqual({ recusado, status: 403 });
      }
    });

    it('should not accept a departamento that is inactive', async () => {
      await banco.manager.update(Department, DEPARTAMENTOS.outro, { isActive: false });

      expect(await baixar(DEPARTAMENTOS.outro)).toBe(403);
      await pedir('get', id, 'autor gestor em outro').expect(200);
    });

    it('should use it for nothing else: a Documento of another departamento stays closed', async () => {
      await pedir('get', caso('Restrito'), 'gestor em outro', { ativo: DEPARTAMENTOS.outro }).expect(404);
      await pedir('get', caso('Restrito'), 'gestor em outro', { ativo: DEPARTAMENTOS.dono }).expect(404);
    });
  });

  it.each(['', '/download'])('should refuse GET :id%s without a session or to someone deactivated', async (rota) => {
    await app.semSessao('get', `${caso('Público')}${rota}`).expect(401);
    await pedir('get', `${caso('Público')}${rota}`, 'desativada').expect(401);
  });
});
