import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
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
import type { Escopo, CodigoPermissao, JwtPayload } from '@ged/types';
import { lerAcesso } from '@/modules/acesso/acesso';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoAtivo,
  idDoDocumento,
  permissoesPorDepartamento,
  pessoa,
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
      { findByUserId: () => Promise.resolve([]) } as never,
      naoUsado,
      naoUsado,
      naoUsado,
      naoUsado,
      conta,
    );
    dossies = new DossiesRepository(repo(Dossie), repo(Document));
  });

  afterAll(async () => {
    await queryRunner?.rollbackTransaction();
    await queryRunner?.release();
    await dataSource?.destroy();
  });

  const ACOES = [
    ['BAIXAR', 'baixam'],
    ['EDITAR_DOCUMENTOS', 'editam'],
    ['GERENCIAR_NIVEL_ACESSO', 'gerenciamNivel'],
  ] as const;

  const documentosQue = (quem: NomeDaPessoa, campo: 'veem' | 'baixam' | 'editam' | 'gerenciamNivel'): string[] =>
    CASOS.filter((caso) => (caso[campo] as readonly string[]).includes(quem))
      .map(({ documento }) => documento)
      .sort();

  describe.each(ATIVAS)('%s', (nome) => {
    it('should list and count exactly the documents this person sees', async () => {
      const { data, total } = await documents.findAll({ dossieId, limit: 100 }, token(nome));
      const visiveis = documentosQue(nome, 'veem');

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

      expect(abertos.sort()).toEqual(documentosQue(nome, 'veem'));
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

      expect(baixados.sort()).toEqual(documentosQue(nome, 'baixam'));
      expect([...baixados, ...recusados].sort()).toEqual(documentosQue(nome, 'veem'));
      for (const [acao, campo] of ACOES) {
        const podem = data.filter((d) => alcanceDe(d).acoes.includes(acao)).map((d) => d.nome);
        expect({ acao, podem: podem.sort() }).toEqual({ acao, podem: documentosQue(nome, campo) });
      }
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
