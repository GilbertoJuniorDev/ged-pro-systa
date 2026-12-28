import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { PermissionsGuard, USER_PERMISSIONS_SERVICE } from '@/common/guards/permissions.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { EnderecamentoController } from '@/modules/enderecamento/enderecamento.controller';
import {
  EnderecamentoService,
  ENDERECAMENTO_REPOSITORY,
} from '@/modules/enderecamento/enderecamento.service';
import { InMemoryEnderecamentoRepository } from '../fakes/enderecamento.fakes';
import { contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';

describe('EnderecamentoController (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let enderecamentos: InMemoryEnderecamentoRepository;
  let hasPermission: jest.Mock;
  let auditLog: jest.Mock;

  function token(role: 'ADMIN' | 'VIEWER' = 'ADMIN'): string {
    return `Bearer ${jwtService.sign({ sub: 'user-uuid-1', email: 'u@ged.local', role })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function criar(body: Record<string, unknown>): Promise<{ id: string }> {
    const res = await http()
      .post('/enderecamentos')
      .set('Authorization', token())
      .send(body)
      .expect(201);
    return res.body.data;
  }

  beforeEach(async () => {
    enderecamentos = new InMemoryEnderecamentoRepository();
    hasPermission = jest.fn().mockResolvedValue(false);
    auditLog = jest.fn().mockResolvedValue(undefined);

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [EnderecamentoController],
      providers: [
        EnderecamentoService,
        { provide: ENDERECAMENTO_REPOSITORY, useValue: enderecamentos },
        { provide: AuditLogsService, useValue: { log: auditLog } },
        { provide: USER_PERMISSIONS_SERVICE, useValue: { hasPermission } },
        JwtStrategy,
        contaDoToken,
        Reflector,
        RolesGuard,
        PermissionsGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterEach(async () => {
    await app.close();
  });

  describe('cadastro hierárquico', () => {
    it('should create a prédio > sala > caixa path and list every node with its parent', async () => {
      const predio = await criar({ nivel: 'PREDIO', nome: 'Sede' });
      const sala = await criar({ nivel: 'SALA', nome: 'Sala 101', paiId: predio.id });
      // Níveis podem ser pulados: a caixa fica direto na sala.
      await criar({ nivel: 'CAIXA', nome: 'Caixa 7', paiId: sala.id });

      const { body } = await http().get('/enderecamentos').set('Authorization', token('VIEWER')).expect(200);

      expect(body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ nivel: 'PREDIO', nome: 'Sede', paiId: null }),
          expect.objectContaining({ nivel: 'SALA', nome: 'Sala 101', paiId: predio.id }),
          expect.objectContaining({ nivel: 'CAIXA', nome: 'Caixa 7', paiId: sala.id }),
        ]),
      );
      expect(body.data).toHaveLength(3);
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({ acao: 'CRIAR_ENDERECAMENTO', entidade: 'Enderecamento' }),
      );
    });

    it('should keep the name as typed but without surrounding or repeated spaces', async () => {
      const { id } = await criar({ nivel: 'PREDIO', nome: '  Anexo   Norte ' });

      const { body } = await http().get('/enderecamentos').set('Authorization', token()).expect(200);

      expect(body.data.find((n: { id: string }) => n.id === id).nome).toBe('Anexo Norte');
    });

    it('should refuse a node under a parent of the same or an inner level', async () => {
      const predio = await criar({ nivel: 'PREDIO', nome: 'Sede' });
      const estante = await criar({ nivel: 'ESTANTE', nome: 'E1', paiId: predio.id });

      await http()
        .post('/enderecamentos')
        .set('Authorization', token())
        .send({ nivel: 'SALA', nome: 'Sala 1', paiId: estante.id })
        .expect(400);
      await http()
        .post('/enderecamentos')
        .set('Authorization', token())
        .send({ nivel: 'ESTANTE', nome: 'E2', paiId: estante.id })
        .expect(400);
    });

    it('should refuse an unknown parent', async () => {
      await http()
        .post('/enderecamentos')
        .set('Authorization', token())
        .send({ nivel: 'SALA', nome: 'Sala 1', paiId: INEXISTENTE })
        .expect(400);
    });

    it('should refuse a sibling of the same level whose name differs only in case or spacing', async () => {
      const predio = await criar({ nivel: 'PREDIO', nome: 'Sede' });
      await criar({ nivel: 'SALA', nome: 'Sala 101', paiId: predio.id });

      await http()
        .post('/enderecamentos')
        .set('Authorization', token())
        .send({ nivel: 'SALA', nome: ' sala  101', paiId: predio.id })
        .expect(409);
      // Mesmo nome em outro pai é outro local.
      const outro = await criar({ nivel: 'PREDIO', nome: 'Anexo' });
      await criar({ nivel: 'SALA', nome: 'Sala 101', paiId: outro.id });
    });

    it('should rename a node and move it under another parent of an outer level', async () => {
      const sede = await criar({ nivel: 'PREDIO', nome: 'Sede' });
      const anexo = await criar({ nivel: 'PREDIO', nome: 'Anexo' });
      const sala = await criar({ nivel: 'SALA', nome: 'Sala 1', paiId: sede.id });

      const { body } = await http()
        .patch(`/enderecamentos/${sala.id}`)
        .set('Authorization', token())
        .send({ nome: 'Sala 2', paiId: anexo.id })
        .expect(200);

      expect(body.data).toEqual(expect.objectContaining({ nome: 'Sala 2', paiId: anexo.id }));
    });

    it('should refuse moving a node under itself or a node of an inner level', async () => {
      const sede = await criar({ nivel: 'PREDIO', nome: 'Sede' });
      const sala = await criar({ nivel: 'SALA', nome: 'Sala 1', paiId: sede.id });

      await http()
        .patch(`/enderecamentos/${sede.id}`)
        .set('Authorization', token())
        .send({ paiId: sala.id })
        .expect(400);
      await http()
        .patch(`/enderecamentos/${sala.id}`)
        .set('Authorization', token())
        .send({ paiId: sala.id })
        .expect(400);
    });

    it('should not accept changing the nível of a node', async () => {
      const sede = await criar({ nivel: 'PREDIO', nome: 'Sede' });

      await http()
        .patch(`/enderecamentos/${sede.id}`)
        .set('Authorization', token())
        .send({ nivel: 'SALA' })
        .expect(400);
    });

    it('should remove a leaf node with nothing stored', async () => {
      const sede = await criar({ nivel: 'PREDIO', nome: 'Sede' });

      await http().delete(`/enderecamentos/${sede.id}`).set('Authorization', token()).expect(204);

      expect(enderecamentos.rows.size).toBe(0);
    });

    it('should refuse removing a node with sublocais or Arquivos stored', async () => {
      const sede = await criar({ nivel: 'PREDIO', nome: 'Sede' });
      const sala = await criar({ nivel: 'SALA', nome: 'Sala 1', paiId: sede.id });
      enderecamentos.arquivosPorNo = (id) => (id === sala.id ? 1 : 0);

      await http().delete(`/enderecamentos/${sede.id}`).set('Authorization', token()).expect(409);
      await http().delete(`/enderecamentos/${sala.id}`).set('Authorization', token()).expect(409);
      expect(enderecamentos.rows.size).toBe(2);
    });

    it('should answer 404 for an unknown node', async () => {
      await http()
        .patch(`/enderecamentos/${INEXISTENTE}`)
        .set('Authorization', token())
        .send({ nome: 'X' })
        .expect(404);
    });
  });

  describe('permissão', () => {
    it('should let a user without ARQUIVOS_MANAGE read but not write', async () => {
      const sede = await criar({ nivel: 'PREDIO', nome: 'Sede' });

      await http().get('/enderecamentos').set('Authorization', token('VIEWER')).expect(200);
      await http()
        .post('/enderecamentos')
        .set('Authorization', token('VIEWER'))
        .send({ nivel: 'PREDIO', nome: 'Anexo' })
        .expect(403);
      await http()
        .patch(`/enderecamentos/${sede.id}`)
        .set('Authorization', token('VIEWER'))
        .send({ nome: 'Matriz' })
        .expect(403);
      await http().delete(`/enderecamentos/${sede.id}`).set('Authorization', token('VIEWER')).expect(403);
    });

    it('should let a VIEWER holding ARQUIVOS_MANAGE write', async () => {
      hasPermission.mockImplementation((_userId: string, nome: string) =>
        Promise.resolve(nome === 'ARQUIVOS_MANAGE'),
      );

      await http()
        .post('/enderecamentos')
        .set('Authorization', token('VIEWER'))
        .send({ nivel: 'PREDIO', nome: 'Anexo' })
        .expect(201);
    });
  });
});
