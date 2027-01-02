import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { Company, Department, Perfil, User, UserDepartment } from '@ged/database';
import { PERFIL_PRONTO, PERMISSOES_DA_EMPRESA, type CodigoPermissao, type Escopo } from '@ged/types';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '@/modules/perfis/concessao/mudanca-de-contas.service';
import { EditarPerfisService } from '@/modules/perfis/edicao/editar-perfis.service';
import { pessoasPorPerfil } from '@/modules/perfis/pessoas-por-perfil';
import { UpdateUserUseCase } from '@/modules/users/use-cases/update-user.use-case';
import { UsersRepository } from '@/modules/users/users.repository';
import { UsersService } from '@/modules/users/users.service';
import { tornarSuperAdmin } from './super-admin';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Criar, alterar e remover perfis contra Postgres real, com pedidos simultâneos de verdade: cada um
// na sua conexão e na sua transação. Banco próprio, com os perfis que a migration cria.
describe('Editar perfis (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let perfis: EditarPerfisService;
  let editarPessoa: UpdateUserUseCase;
  let contas: UsersService;
  let systa: string;
  let fin: string;
  let rh: string;

  const SEM_GERENCIAR = PERMISSOES_DA_EMPRESA.filter((codigo) => codigo !== 'GERENCIAR_USUARIOS_PERFIS');

  beforeAll(async () => {
    banco = await createEmptyDatabase('editar_perfis');
    await banco.migrar();
    ({ dataSource } = banco);
    const mudancas = new MudancaDeContasService(dataSource);
    perfis = new EditarPerfisService(mudancas);
    editarPessoa = new UpdateUserUseCase(mudancas, new DarPerfisService());
    contas = new UsersService(
      new UsersRepository(dataSource.getRepository(User)),
      { hasLogsByUser: () => Promise.resolve(false) } as unknown as AuditLogsService,
      mudancas,
    );
  });
  afterAll(async () => {
    await banco?.destroy();
  });

  beforeEach(async () => {
    await dataSource.query('TRUNCATE "users", "departments", "company" CASCADE');
    await dataSource.query('DELETE FROM "perfis" WHERE NOT ("id" = ANY($1))', [Object.values(PERFIL_PRONTO)]);
    await dataSource.manager.update(Perfil, { id: PERFIL_PRONTO.ADMINISTRADOR }, { permissoes: [...PERMISSOES_DA_EMPRESA] });
    systa = await pessoa('systa');
    await tornarSuperAdmin(dataSource, systa);
    ({ id: fin } = await dataSource.manager.save(Department, { nome: 'Financeiro', sigla: 'FIN' }));
    ({ id: rh } = await dataSource.manager.save(Department, { nome: 'RH', sigla: 'RH' }));
  });

  async function pessoa(nome: string, dados: Partial<User> = {}): Promise<string> {
    const { id } = await dataSource.manager.save(User, {
      name: nome, email: `${nome}@teste.local`, passwordHash: 'x', ...dados,
    });
    return id;
  }

  async function perfil(nome: string, escopo: Escopo, permissoes: readonly CodigoPermissao[]): Promise<string> {
    const { id } = await dataSource.manager.save(Perfil, { nome, escopo, permissoes: [...permissoes] });
    return id;
  }

  const lerPerfil = (id: string) => dataSource.manager.findOneBy(Perfil, { id });
  const recusas = (resultados: PromiseSettledResult<unknown>[]) =>
    resultados.flatMap((r) => (r.status === 'rejected' ? [r.reason as Error] : []));

  /** Quantos ativos ainda gerenciam usuários e perfis, seja qual for o perfil. */
  async function administram(): Promise<number> {
    const ativos = await dataSource.manager.find(User, { where: { isActive: true }, relations: { perfilEmpresa: true } });
    return ativos.filter((u) => u.perfilEmpresa?.permissoes.includes('GERENCIAR_USUARIOS_PERFIS')).length;
  }

  it('should store a new perfil and every change made later', async () => {
    const { id } = await perfis.criar(systa, {
      nome: 'Estágio', escopo: 'DEPARTAMENTO', descricao: 'Só protocola.', permissoes: ['PROTOCOLAR'],
    });
    expect(await lerPerfil(id)).toMatchObject({
      nome: 'Estágio', escopo: 'DEPARTAMENTO', descricao: 'Só protocola.', permissoes: ['VISUALIZAR', 'PROTOCOLAR'],
    });

    await perfis.alterar(systa, id.toUpperCase(), { nome: 'Estagiários', descricao: null, permissoes: ['BAIXAR'] });
    expect(await lerPerfil(id)).toMatchObject({
      nome: 'Estagiários', descricao: null, permissoes: ['VISUALIZAR', 'BAIXAR'],
    });

    await perfis.remover(systa, id);
    expect(await lerPerfil(id)).toBeNull();
  });

  it('should keep in the RED the permissions the ready perfil has only for the GED', async () => {
    await dataSource.manager.save(Company, { cnpj: '11222333000181', razaoSocial: 'Empresa S.A.', modoUso: 'RED' });
    const antes = (await lerPerfil(PERFIL_PRONTO.GESTOR_DOCUMENTAL))?.permissoes ?? [];

    const { depois } = await perfis.alterar(systa, PERFIL_PRONTO.GESTOR_DOCUMENTAL, { permissoes: ['VISUALIZAR'] });

    expect(depois.permissoes).toEqual(['VISUALIZAR', 'TRANSFERIR_RECOLHER', 'APROVAR_EXCLUSAO', 'MONTAR_ELIMINACAO']);
    expect((await lerPerfil(PERFIL_PRONTO.GESTOR_DOCUMENTAL))?.permissoes).toEqual(depois.permissoes);
    await dataSource.manager.update(Perfil, { id: PERFIL_PRONTO.GESTOR_DOCUMENTAL }, { permissoes: antes });
  });

  it('should count each person once, and refuse to remove a perfil in use', async () => {
    const [ana, bia] = [await pessoa('ana', { perfilEmpresaId: PERFIL_PRONTO.AUDITOR }), await pessoa('bia', { isActive: false })];
    await dataSource.manager.save(UserDepartment, [
      { usuarioId: ana, departamentoId: fin, perfilId: PERFIL_PRONTO.CONSULTA },
      { usuarioId: ana, departamentoId: rh, perfilId: PERFIL_PRONTO.CONSULTA },
      { usuarioId: bia, departamentoId: rh, perfilId: PERFIL_PRONTO.CONSULTA },
    ]);

    expect(Object.fromEntries(await pessoasPorPerfil(dataSource.manager))).toEqual({
      [PERFIL_PRONTO.AUDITOR]: 1,
      [PERFIL_PRONTO.CONSULTA]: 2,
    });
    await expect(perfis.remover(systa, PERFIL_PRONTO.CONSULTA)).rejects.toThrow('2 pessoas têm o perfil "Consulta"');
    await expect(perfis.remover(systa, PERFIL_PRONTO.AUDITOR)).rejects.toThrow('1 pessoa tem o perfil "Auditor"');
  });

  it('should recognise the own perfil however the id is written', async () => {
    const direcao = await perfil('Direção', 'EMPRESA', PERMISSOES_DA_EMPRESA);
    const ada = await pessoa('ada', { perfilEmpresaId: direcao });

    for (const id of [direcao, PERFIL_PRONTO.ADMINISTRADOR]) {
      await expect(perfis.alterar(ada, id.toUpperCase(), { nome: 'Outro' })).rejects.toThrow(ForbiddenException);
      await expect(perfis.remover(ada, id.toUpperCase())).rejects.toThrow(ForbiddenException);
    }
  });

  describe('pedidos simultâneos', () => {
    // Mais pedidos que conexões do pool: quem espera a trava não pode impedir quem a tem.
    const TODOS = 15;

    it('should leave one perfil that administers when all lose the permission at once', async () => {
      const ids = await Promise.all(Array.from({ length: TODOS }, (_, i) => perfil(`Direção ${i}`, 'EMPRESA', PERMISSOES_DA_EMPRESA)));
      await Promise.all(ids.map((perfilEmpresaId, i) => pessoa(`p${i}`, { perfilEmpresaId })));

      const falhas = recusas(
        await Promise.allSettled(ids.map((id) => perfis.alterar(systa, id, { permissoes: SEM_GERENCIAR }))),
      );

      expect(falhas).toEqual([expect.any(ConflictException)]);
      expect(await administram()).toBe(1);
    });

    it('should hold when one Administrador leaves as the perfil of the other loses the permission', async () => {
      const direcao = await perfil('Direção', 'EMPRESA', PERMISSOES_DA_EMPRESA);
      for (let rodada = 0; rodada < 10; rodada++) {
        await dataSource.manager.update(Perfil, { id: direcao }, { permissoes: [...PERMISSOES_DA_EMPRESA] });
        await pessoa(`a${rodada}`, { perfilEmpresaId: direcao });
        const b = await pessoa(`b${rodada}`, { perfilEmpresaId: PERFIL_PRONTO.ADMINISTRADOR });
        const sair = [
          () => contas.setActive(b, false, systa),
          () => contas.remove(b, systa),
          () => editarPessoa.execute(systa, b, { perfilEmpresaId: PERFIL_PRONTO.AUDITOR }),
        ][rodada % 3];

        const falhas = recusas(
          await Promise.allSettled([perfis.alterar(systa, direcao, { permissoes: SEM_GERENCIAR }), sair?.()]),
        );

        expect(falhas).toEqual([expect.any(ConflictException)]);
        expect(await administram()).toBe(1);
        await dataSource.query('DELETE FROM "users" WHERE "id" <> $1', [systa]);
      }
    });

    it('should refuse the one who has just lost the permission when two take it from each other', async () => {
      const [x, y] = [await perfil('Direção', 'EMPRESA', PERMISSOES_DA_EMPRESA), await perfil('Chefia', 'EMPRESA', PERMISSOES_DA_EMPRESA)];
      const [ada, bia] = [await pessoa('ada', { perfilEmpresaId: x }), await pessoa('bia', { perfilEmpresaId: y })];

      const falhas = recusas(
        await Promise.allSettled([
          perfis.alterar(ada, y, { permissoes: SEM_GERENCIAR }),
          perfis.alterar(bia, x, { permissoes: SEM_GERENCIAR }),
        ]),
      );

      expect(falhas).toEqual([expect.any(ForbiddenException)]);
      expect(await administram()).toBe(1);
    });

    it('should never remove a perfil that is being given, nor give one that was removed', async () => {
      const ana = await pessoa('ana');
      for (let rodada = 0; rodada < 10; rodada++) {
        const id = await perfil(`Temporário ${rodada}`, 'EMPRESA', ['CONSULTAR_AUDITORIA']);

        const [remocao, concessao] = await Promise.allSettled([
          perfis.remover(systa, id),
          editarPessoa.execute(systa, ana, { perfilEmpresaId: id }),
        ]);

        const tem = (await dataSource.manager.findOneByOrFail(User, { id: ana })).perfilEmpresaId === id;
        expect((await lerPerfil(id)) !== null).toBe(tem);
        expect(recusas([remocao, concessao])).toEqual([expect.any(tem ? ConflictException : BadRequestException)]);
      }
    });

    it('should create only one perfil with a name, and answer 409 to the others', async () => {
      const nomes = ['Gestão', 'GESTÃO', 'gestão', 'Gestão'];

      const falhas = recusas(
        await Promise.allSettled(nomes.map((nome) => perfis.criar(systa, { nome, escopo: 'EMPRESA', permissoes: [] }))),
      );

      expect(falhas).toHaveLength(3);
      expect(falhas.every((f) => f instanceof ConflictException)).toBe(true);
    });
  });
});
