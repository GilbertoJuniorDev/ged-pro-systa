import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { Readable } from 'stream';
import * as request from 'supertest';
import {
  type Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  Perfil,
  User,
  UserDepartment,
} from '@ged/database';
import type { CodigoPermissao, Escopo, Role } from '@ged/types';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AcessoModule } from '@/modules/acesso/acesso.module';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsController } from '@/modules/documents/documents.controller';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DOCUMENT_REPOSITORY } from '@/modules/documents/interfaces/document-repository.interface';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import { STORAGE_SERVICE } from '@/modules/storage/interfaces/storage.interface';
import { UserDepartmentsService } from '@/modules/user-departments/user-departments.service';
import { BancoFalso } from '../fakes/banco.fakes';
import {
  CASOS,
  DEPARTAMENTOS,
  NOMES_DAS_PESSOAS,
  idDaPessoa,
  idDoDocumento,
  permissoesPorDepartamento,
  pessoa,
  type NomeDaPessoa,
} from '../fixtures/acesso-aos-documentos';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const INEXISTENTE = '99999999-0000-4000-8000-000000000001';

/**
 * Quem abre e quem baixa um Documento pela API: o gabarito da spec #79 com a decisão de produção e os
 * perfis no banco. Listas e totais são SQL e se provam em `test/db/acesso-aos-documentos.db-spec.ts`.
 */
describe('Ver e baixar Documentos (integration)', () => {
  let app: INestApplication;
  const banco = new BancoFalso();
  const update = jest.fn();

  const perfil = (escopo: Escopo, permissoes: readonly CodigoPermissao[]): string =>
    banco.inserir(Perfil, { nome: 'Teste', escopo, permissoes: [...permissoes] }).id;

  const documento = (id: string): Document | null => {
    const caso = CASOS.find((c) => idDoDocumento(c) === id);
    if (!caso) return null;
    return {
      id,
      nome: caso.documento,
      nivelAcesso: caso.nivel,
      departamentoId: caso.departamento && DEPARTAMENTOS[caso.departamento],
      criadoPor: caso.autor ? idDaPessoa(caso.autor) : null,
      temporalidadeId: null,
      dossieId: null,
      dataDocumento: '2026-01-01',
      faseDesde: '2026-01-01',
      excluidoEm: null,
      exclusaoSolicitadaEm: null,
      validade: null,
      arquivoNome: 'conteudo.pdf',
      arquivoChave: `segredo/${id}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 8,
    } as unknown as Document;
  };

  beforeAll(async () => {
    const naoUsado = { useValue: {} };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
        {
          module: class BancoModule {},
          global: true,
          providers: [{ provide: getDataSourceToken(), useValue: banco.dataSource }],
          exports: [getDataSourceToken()],
        },
        AcessoModule,
      ],
      controllers: [DocumentsController],
      providers: [
        DocumentsService,
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        {
          provide: DOCUMENT_REPOSITORY,
          useValue: {
            findById: (id: string) => Promise.resolve(documento(id)),
            findNomes: () => Promise.resolve({ departamentoNome: null, protocoladoPor: null }),
            update,
          },
        },
        { provide: STORAGE_SERVICE, useValue: { getStream: () => Promise.resolve(Readable.from(['conteudo'])) } },
        { provide: getRepositoryToken(DocumentAccessDepartment), useValue: banco.repositorio(DocumentAccessDepartment) },
        { provide: getRepositoryToken(DocumentAccessUser), useValue: banco.repositorio(DocumentAccessUser) },
        {
          provide: UserDepartmentsService,
          useValue: {
            findByUserId: (usuarioId: string) =>
              Promise.resolve(banco.linhas(UserDepartment).filter((v) => v.usuarioId === usuarioId)),
          },
        },
        { provide: ModoUsoService, useValue: { permite: () => Promise.resolve(true) } },
        { provide: AuditLogsService, useValue: { log: () => Promise.resolve() } },
        { provide: getRepositoryToken(Dossie), ...naoUsado },
        { provide: ClassesService, ...naoUsado },
        { provide: UploadDocumentUseCase, ...naoUsado },
        { provide: ApplyDocumentConfidentialityUseCase, ...naoUsado },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    banco.limpar();
    update.mockReset();
    for (const nome of NOMES_DAS_PESSOAS) {
      const { superAdmin, desativada, empresa } = pessoa(nome);
      banco.inserir(User, {
        id: idDaPessoa(nome),
        role: superAdmin ? 'SUPER_ADMIN' : 'VIEWER',
        isActive: !desativada,
        perfilEmpresaId: empresa ? perfil('EMPRESA', empresa) : null,
      });
      for (const [departamentoId, permissoes] of permissoesPorDepartamento(nome)) {
        banco.inserir(UserDepartment, {
          usuarioId: idDaPessoa(nome),
          departamentoId,
          perfilId: perfil('DEPARTAMENTO', permissoes),
        });
      }
    }
    for (const caso of CASOS) {
      const documentId = idDoDocumento(caso);
      if (caso.adicional) {
        banco.inserir(DocumentAccessDepartment, { documentId, departamentoId: DEPARTAMENTOS.adicional });
      }
      for (const liberada of caso.liberadas ?? []) {
        banco.inserir(DocumentAccessUser, { documentId, usuarioId: idDaPessoa(liberada) });
      }
    }
  });

  // O papel do token é o de quando a pessoa entrou: não decide nada.
  const pedir = (metodo: 'get' | 'patch' | 'delete', caminho: string, quem: NomeDaPessoa, role: Role = 'VIEWER') =>
    request(app.getHttpServer())
      [metodo](`/documents/${caminho}`)
      .set(
        'Authorization',
        `Bearer ${app.get(JwtService).sign({ sub: idDaPessoa(quem), email: 'x@ged.local', role })}`,
      );

  const caso = (nome: string): string => {
    const encontrado = CASOS.find(({ documento: titulo }) => titulo === nome);
    if (!encontrado) throw new Error(`Caso não encontrado: ${nome}`);
    return idDoDocumento(encontrado);
  };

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
        expect({ nome, acoes: detalhe.body.acoes }).toEqual({ nome, acoes: baixam.includes(nome) ? ['BAIXAR'] : [] });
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

    const vinculo = banco.linhas(UserDepartment).find((v) => v.usuarioId === idDaPessoa('consulta no dono'));
    if (!vinculo) throw new Error('vínculo não encontrado');
    vinculo.perfilId = perfil('DEPARTAMENTO', ['VISUALIZAR']);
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
    await pedir('get', caso('Restrito'), 'sem perfil', 'SUPER_ADMIN').expect(404);
    await pedir('get', caso('Sigiloso'), 'sem perfil', 'ADMIN').expect(404);
  });

  it.each(['', '/download'])('should refuse GET :id%s without a session or to someone deactivated', async (rota) => {
    await request(app.getHttpServer()).get(`/documents/${caso('Público')}${rota}`).expect(401);
    await pedir('get', `${caso('Público')}${rota}`, 'desativada').expect(401);
  });

  // Ver mais não é alterar mais: as ações só passam ao perfil nos próximos tickets.
  describe('o que se pode alterar', () => {
    const alterar = async (documentId: string, quem: NomeDaPessoa): Promise<number> => {
      const { status } = await pedir('patch', documentId, quem).send({ descricao: 'nova' });
      return status;
    };

    beforeEach(() => {
      // Todos estes perfis também editam.
      for (const linha of banco.linhas(Perfil)) {
        if (linha.escopo === 'DEPARTAMENTO') linha.permissoes = [...linha.permissoes, 'EDITAR_DOCUMENTOS'];
      }
    });

    it.each<[string, NomeDaPessoa, string]>([
      ['a Sigiloso opened by "Acessar sigilosos"', 'sigilosos no dono', 'Sigiloso'],
      ['a Sigiloso, for the Super Admin', 'Super Admin', 'Sigiloso'],
      ['a Sigiloso, for who accesses all the departamentos', 'todos os departamentos', 'Sigiloso'],
      ['a Restrito opened by "Acessar todos os departamentos"', 'todos os departamentos', 'Restrito'],
      ['a Restrito opened by the departamento adicional', 'consulta no adicional', 'Restrito com departamento adicional'],
      ['a Público of another departamento', 'consulta em outro', 'Público'],
    ])('should not let anyone alter %s', async (_caso, quem, titulo) => {
      expect(await alterar(caso(titulo), quem)).toBe(404);
      expect(update).not.toHaveBeenCalled();
    });

    it('should say so to the screen', async () => {
      const podeAlterar = async (titulo: string, quem: NomeDaPessoa) =>
        (await pedir('get', caso(titulo), quem).expect(200)).body.podeAlterar;

      expect(await podeAlterar('Restrito', 'consulta no dono')).toBe(true);
      expect(await podeAlterar('Sigiloso', 'sigilosos no dono')).toBe(false);
      expect(await podeAlterar('Sigiloso', 'liberada que consulta no dono')).toBe(true);
      expect(await podeAlterar('Restrito', 'todos os departamentos')).toBe(false);
    });
  });
});
