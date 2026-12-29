import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  Arquivo,
  ArquivoDepartment,
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  Perfil,
  ROLE,
  User,
  UserDepartment,
} from '@ged/database';
import { ACOES_NO_DOCUMENTO, type AcaoNoDocumento, type CodigoPermissao, type Escopo, type JwtPayload } from '@ged/types';
import { lerAcesso } from '@/modules/acesso/acesso';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ClassificarDocumentosService, type FiltroFila, type ItemNaFila } from '@/modules/classificar-documentos/classificar-documentos.service';
import { DashboardRepository } from '@/modules/dashboard/dashboard.repository';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoAtivo,
  idDoDocumento,
  permissoesPorDepartamento,
  pessoa,
  quemPode,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';
import { createTestDataSource } from './test-database';

// O gabarito de `test/fixtures/acesso-aos-documentos.ts` gravado no Postgres, com os perfis e as
// liberações lidos de lá: a decisão (abrir, baixar, editar) e o espelho em SQL (lista, total) dão o mesmo.
describe('Acesso aos Documentos: a decisão e o espelho em SQL (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let manager: EntityManager;
  let repository: DocumentsRepository;
  let documents: DocumentsService;
  let dossies: DossiesRepository;
  let fila: ClassificarDocumentosService;
  let dashboard: DashboardRepository;
  let conta: ContaAtualService;
  let dossieId: string;

  const ATIVAS = NOMES_DAS_PESSOAS.filter((nome) => pessoa(nome).desativada !== true);
  const token = (nome: NomeDaPessoa): JwtPayload => ({
    sub: idDaPessoa(nome),
    email: 'x@teste.local',
    role: ROLE.VIEWER,
    departamentoAtivoId: idDoAtivo(nome),
  });

  const criarPerfil = async (escopo: Escopo, permissoes: readonly CodigoPermissao[]): Promise<string> =>
    (await manager.save(Perfil, { nome: `Teste ${crypto.randomUUID()}`, escopo, permissoes: [...permissoes] })).id;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    ({ manager } = queryRunner);

    for (const [nome, id] of Object.entries(DEPARTAMENTOS)) {
      await manager.insert(Department, { id, nome: `Acesso ${nome}`, sigla: `AC${nome.slice(0, 3).toUpperCase()}` });
    }
    for (const nome of NOMES_DAS_PESSOAS) {
      const { superAdmin, desativada, empresa } = pessoa(nome);
      await manager.insert(User, {
        id: idDaPessoa(nome),
        name: nome,
        email: `${idDaPessoa(nome)}@teste.local`,
        passwordHash: 'x',
        isActive: !desativada,
        role: superAdmin ? ROLE.SUPER_ADMIN : ROLE.VIEWER,
        perfilEmpresaId: empresa ? await criarPerfil('EMPRESA', empresa) : null,
      });
      for (const [departamentoId, permissoes] of permissoesPorDepartamento(nome)) {
        await manager.insert(UserDepartment, {
          usuarioId: idDaPessoa(nome),
          departamentoId,
          perfilId: await criarPerfil('DEPARTAMENTO', permissoes),
        });
      }
    }
    dossieId = (
      await manager.save(Dossie, { nome: 'Dossiê', departamentoId: DEPARTAMENTOS.dono, dataAbertura: new Date() })
    ).id;
    for (const [i, caso] of CASOS.entries()) {
      const documentId = idDoDocumento(caso);
      await manager.insert(Document, {
        id: documentId,
        nome: caso.documento,
        nivelAcesso: caso.nivel,
        departamentoId: caso.departamento && DEPARTAMENTOS[caso.departamento],
        criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
        dossieId,
        origem: 'NATO_DIGITAL',
        dataDocumento: new Date(),
        faseDesde: new Date(),
        numeroProtocolo: `2096/${String(i).padStart(6, '0')}`,
        arquivoNome: 'd.pdf',
        arquivoChave: `documentos/acesso-${i}.pdf`,
        arquivoMimeType: 'application/pdf',
        arquivoTamanho: 1,
      });
      if (caso.adicional) {
        await manager.insert(DocumentAccessDepartment, { documentId, departamentoId: DEPARTAMENTOS.adicional });
      }
      for (const liberada of caso.liberadas ?? []) {
        await manager.insert(DocumentAccessUser, { documentId, usuarioId: idDaPessoa(liberada) });
      }
    }

    const naoUsado = {} as never;
    const repo = <T extends object>(entidade: new () => T) => manager.getRepository(entidade);
    conta = new ContaAtualService({ manager } as never);
    repository = new DocumentsRepository(repo(Document));
    documents = new DocumentsService(
      repository,
      { getStream: () => Promise.resolve('conteúdo') } as never,
      naoUsado,
      naoUsado,
      naoUsado,
      repo(DocumentAccessDepartment),
      repo(DocumentAccessUser),
      naoUsado,
      naoUsado,
      { permite: () => Promise.resolve(true) } as never,
      conta,
    );
    dossies = new DossiesRepository(repo(Dossie), repo(Document));
    const arquivos = new ArquivosRepository(
      repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
    );
    fila = new ClassificarDocumentosService(
      new DossiesService(dossies, naoUsado, arquivos, naoUsado, naoUsado, naoUsado, conta),
      documents, naoUsado, naoUsado, conta,
    );
    dashboard = new DashboardRepository(repo(Document), repo(Arquivo), repo(Department), repo(User), repo(Dossie));
  });

  afterAll(async () => {
    await queryRunner?.rollbackTransaction();
    await queryRunner?.release();
    await dataSource?.destroy();
  });

  /** Os Documentos do gabarito em que a pessoa pode isto. */
  const documentosQue = (quem: NomeDaPessoa, acao: 'VISUALIZAR' | AcaoNoDocumento): string[] =>
    CASOS.filter((caso) => quemPode(caso, acao).includes(quem))
      .map(({ documento }) => documento)
      .sort();

  const temEmAlgum = (quem: NomeDaPessoa, codigo: CodigoPermissao): boolean =>
    pessoa(quem).superAdmin === true ||
    (pessoa(quem).empresa ?? []).includes('ACESSAR_TODOS_DEPARTAMENTOS') ||
    permissoesPorDepartamento(quem).some(([, permissoes]) => permissoes.includes(codigo));

  /** Com todos os Documentos neste estado, desfeito ao fim. */
  async function comTodos(campos: string, trabalho: () => Promise<void>): Promise<void> {
    await manager.query('SAVEPOINT estado');
    try {
      await manager.query(`UPDATE documents SET ${campos} WHERE dossie_id = $1`, [dossieId]);
      await trabalho();
    } finally {
      await manager.query('ROLLBACK TO SAVEPOINT estado');
    }
  }

  describe.each(ATIVAS)('%s', (nome) => {
    it('should list and count exactly the documents this person sees', async () => {
      const { data, total } = await documents.findAll({ dossieId, limit: 100 }, token(nome));
      const visiveis = documentosQue(nome, 'VISUALIZAR');

      expect(data.map((d) => d.nome).sort()).toEqual(visiveis);
      expect(total).toBe(visiveis.length);
      const { total: indicado } = await documents.indicadores({ dossieId }, token(nome));
      expect(indicado).toBe(visiveis.length);
      const porDossie = await dossies.countDocumentsByDossie([dossieId], await conta.acesso(token(nome)));
      expect(porDossie.get(dossieId) ?? 0).toBe(visiveis.length);
    });

    it('should open the same documents that the list brings, and answer 404 for the others', async () => {
      const abertos: string[] = [];
      for (const caso of CASOS) {
        const resposta = await documents.findOne(idDoDocumento(caso), token(nome)).catch((erro: unknown) => erro);
        if (resposta instanceof NotFoundException) continue;
        abertos.push((resposta as Document).nome);
      }

      expect(abertos.sort()).toEqual(documentosQue(nome, 'VISUALIZAR'));
    });

    it('should download only with the permission, and say in the list what can be done', async () => {
      const baixados: string[] = [];
      const recusados: string[] = [];
      for (const caso of CASOS) {
        const resposta = await documents.getDownload(idDoDocumento(caso), token(nome)).catch((erro: unknown) => erro);
        if (resposta instanceof ForbiddenException) recusados.push(caso.documento);
        else if (!(resposta instanceof NotFoundException)) baixados.push(caso.documento);
      }
      const { data } = await documents.findAll({ dossieId, limit: 100 }, token(nome));
      const alcanceDe = await documents.alcanceDe(data, token(nome));

      expect(baixados.sort()).toEqual(documentosQue(nome, 'BAIXAR'));
      expect([...baixados, ...recusados].sort()).toEqual(documentosQue(nome, 'VISUALIZAR'));
      for (const acao of ACOES_NO_DOCUMENTO) {
        const podem = data.filter((d) => alcanceDe(d).acoes.includes(acao)).map((d) => d.nome);
        expect({ acao, podem: podem.sort() }).toEqual({ acao, podem: documentosQue(nome, acao) });
      }
    });

    it.each([
      ['a Lixeira', 'GERENCIAR_LIXEIRA', "excluido_em = now(), motivo_exclusao = 'x'",
        (departamentoId?: string) => documents.findAllNaLixeira({ limit: 100, departamentoId }, token(nome))],
      ['Exclusões pendentes', 'APROVAR_EXCLUSAO', "exclusao_solicitada_em = now(), motivo_exclusao_solicitada = 'x'",
        (departamentoId?: string) => documents.findAllComExclusaoPendente({ limit: 100, departamentoId }, token(nome))],
    ] as const)('should list in %s what this person sees, and say on which they can act', async (_fila, acao, estado, listar) => {
      await comTodos(estado, async () => {
        if (!temEmAlgum(nome, acao)) {
          await expect(listar()).rejects.toThrow(ForbiddenException);
          return;
        }
        const { data, total } = await listar();
        const alcanceDe = await documents.alcanceDe(data, token(nome));

        expect(data.map((d) => d.nome).sort()).toEqual(documentosQue(nome, 'VISUALIZAR'));
        expect(total).toBe(data.length);
        const podem = data.filter((d) => alcanceDe(d).acoes.includes(acao)).map((d) => d.nome);
        expect(podem.sort()).toEqual(documentosQue(nome, acao));
        // Filtrar por qualquer departamento, até um em que não pode nada, só reduz a mesma lista.
        for (const departamentoId of Object.values(DEPARTAMENTOS)) {
          const filtrada = await listar(departamentoId);
          const dele = data.filter((d) => d.departamentoId === departamentoId);
          expect(filtrada.data.map((d) => d.nome).sort()).toEqual(dele.map((d) => d.nome).sort());
          expect(filtrada.total).toBe(dele.length);
        }
      });
    });

    it('should list in Classificar what this person sees, and as many as the Dashboard says', async () => {
      await comTodos('dossie_id = NULL', async () => {
        if (!temEmAlgum(nome, 'CLASSIFICAR')) {
          await expect(fila.listarDocumentos({}, token(nome))).rejects.toThrow(ForbiddenException);
          await expect(fila.listarDossies({}, token(nome))).rejects.toThrow(ForbiddenException);
          return;
        }
        const avulsos = await fila.listarDocumentos({ limit: 100 }, token(nome));
        const pastas = await fila.listarDossies({ limit: 100 }, token(nome));

        expect(avulsos.data.map(({ item }) => item.nome).sort()).toEqual(documentosQue(nome, 'VISUALIZAR'));
        expect(avulsos.total).toBe(avulsos.data.length);
        // Sem departamento de destino escolhido, todo item que a pessoa classifica e edita está livre.
        const livres = avulsos.data.filter(({ impedimento }) => impedimento === null).map(({ item }) => item.nome);
        expect(livres.sort()).toEqual(
          documentosQue(nome, 'CLASSIFICAR').filter(
            (documento) =>
              CASOS.find((caso) => caso.documento === documento)?.departamento !== null ||
              documentosQue(nome, 'EDITAR_DOCUMENTOS').includes(documento),
          ),
        );
        const pendentes = await dashboard.countPendentesClassificacao({
          acesso: await conta.acesso(token(nome)),
          accessScope: null,
        });
        expect(pendentes).toBe(avulsos.total + pastas.total);

        for (const departamentoId of Object.values(DEPARTAMENTOS)) {
          for (const [listar, { data }] of [
            [(f: FiltroFila) => fila.listarDocumentos(f, token(nome)), avulsos],
            [(f: FiltroFila) => fila.listarDossies(f, token(nome)), pastas],
          ] as const) {
            const situacao = (itens: readonly ItemNaFila<Document | Dossie>[]) =>
              itens.map(({ item, impedimento }) => [item.nome, impedimento]).sort();
            const filtrada = await listar({ limit: 100, departamentoId });
            const doDepartamento = (data as readonly ItemNaFila<Document | Dossie>[]).filter(({ item }) => item.departamentoId === departamentoId);
            expect(situacao(filtrada.data)).toEqual(situacao(doDepartamento));
          }
        }
      });
    });
  });

  it('should show nothing to someone deactivated', async () => {
    await expect(documents.findAll({ dossieId }, token('desativada'))).rejects.toThrow('Token de acesso inválido');
    // Nem a consulta sozinha, sem a recusa da sessão à frente dela.
    const acesso = await lerAcesso(manager, idDaPessoa('desativada'));
    if (!acesso) throw new Error('pessoa desativada não gravada');
    expect(await repository.count({ dossieId, acesso })).toBe(0);
  });
});
