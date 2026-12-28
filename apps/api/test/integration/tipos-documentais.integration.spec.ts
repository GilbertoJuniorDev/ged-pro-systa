import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import type { TipoDocumental } from '@ged/database';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { TiposDocumentaisController } from '@/modules/tipos-documentais/tipos-documentais.controller';
import {
  TiposDocumentaisService,
  TIPO_DOCUMENTAL_REPOSITORY,
} from '@/modules/tipos-documentais/tipos-documentais.service';
import { InMemoryTipoDocumentalRepository } from '../fakes/tipos-documentais.fakes';
import { bancoComPermissoes, contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

describe('Tipos documentais (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let tipos: InMemoryTipoDocumentalRepository;

  function token(quem: 'gestora' | 'leitora' = 'gestora'): string {
    return `Bearer ${jwtService.sign({ sub: quem, email: 'u@ged.local', role: 'VIEWER' })}`;
  }

  function http(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  async function criar(body: Record<string, unknown>): Promise<TipoDocumental> {
    const res = await http()
      .post('/tipos-documentais')
      .set('Authorization', token())
      .send(body)
      .expect(201);
    return res.body.data;
  }

  beforeEach(async () => {
    tipos = new InMemoryTipoDocumentalRepository();

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [TiposDocumentaisController],
      providers: [
        TiposDocumentaisService,
        { provide: TIPO_DOCUMENTAL_REPOSITORY, useValue: tipos },
        { provide: AuditLogsService, useValue: { log: jest.fn().mockResolvedValue(undefined) } },
        JwtStrategy,
        contaDoToken,
        Reflector,
        bancoComPermissoes({ gestora: ['GERENCIAR_ENDERECAMENTO_TIPOS'], leitora: [] }),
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

  it('should let the administrador create Tipos documentais, listed by nome', async () => {
    await criar({ nome: 'Ofício' });
    await criar({ nome: 'Contrato', descricao: 'Contratos com fornecedores' });

    const { body } = await http().get('/tipos-documentais').set('Authorization', token()).expect(200);

    expect(body.data).toEqual([
      expect.objectContaining({ nome: 'Contrato', descricao: 'Contratos com fornecedores', isActive: true }),
      expect.objectContaining({ nome: 'Ofício', descricao: null, isActive: true }),
    ]);
  });

  it('should let any user list the Tipos documentais, to choose one when protocolando', async () => {
    await criar({ nome: 'Ofício' });

    const { body } = await http()
      .get('/tipos-documentais')
      .set('Authorization', token('leitora'))
      .expect(200);

    expect(body.data).toEqual([expect.objectContaining({ nome: 'Ofício' })]);
  });

  it('should refuse writes from who does not manage tipos documentais', async () => {
    const tipo = await criar({ nome: 'Ofício' });

    await http()
      .post('/tipos-documentais')
      .set('Authorization', token('leitora'))
      .send({ nome: 'Contrato' })
      .expect(403);
    await http()
      .patch(`/tipos-documentais/${tipo.id}`)
      .set('Authorization', token('leitora'))
      .send({ nome: 'Memorando' })
      .expect(403);
    await http()
      .delete(`/tipos-documentais/${tipo.id}`)
      .set('Authorization', token('leitora'))
      .expect(403);
  });

  it('should refuse a duplicated nome, ignoring case', async () => {
    await criar({ nome: 'Ofício' });

    await http()
      .post('/tipos-documentais')
      .set('Authorization', token())
      .send({ nome: 'ofício' })
      .expect(409);
  });

  it('should refuse a nome too short', async () => {
    await http()
      .post('/tipos-documentais')
      .set('Authorization', token())
      .send({ nome: 'O' })
      .expect(400);
  });

  it('should rename and deactivate a Tipo documental', async () => {
    const tipo = await criar({ nome: 'Ofico' });

    const { body } = await http()
      .patch(`/tipos-documentais/${tipo.id}`)
      .set('Authorization', token())
      .send({ nome: 'Ofício', isActive: false })
      .expect(200);

    expect(body.data).toEqual(expect.objectContaining({ id: tipo.id, nome: 'Ofício', isActive: false }));
  });

  it('should refuse renaming to the nome of another Tipo documental', async () => {
    await criar({ nome: 'Ofício' });
    const contrato = await criar({ nome: 'Contrato' });

    await http()
      .patch(`/tipos-documentais/${contrato.id}`)
      .set('Authorization', token())
      .send({ nome: 'Ofício' })
      .expect(409);
  });

  it('should delete a Tipo documental not used by any Documento', async () => {
    const tipo = await criar({ nome: 'Ofício' });

    await http().delete(`/tipos-documentais/${tipo.id}`).set('Authorization', token()).expect(204);

    const { body } = await http().get('/tipos-documentais').set('Authorization', token()).expect(200);
    expect(body.data).toEqual([]);
  });

  it('should refuse deleting a Tipo documental used by a Documento', async () => {
    const tipo = await criar({ nome: 'Ofício' });
    tipos.usadosPorDocumentos.add(tipo.id);

    await http().delete(`/tipos-documentais/${tipo.id}`).set('Authorization', token()).expect(409);
  });

  it('should answer 404 for an unknown Tipo documental', async () => {
    await http()
      .patch('/tipos-documentais/99999999-9999-4999-8999-999999999999')
      .set('Authorization', token())
      .send({ nome: 'Ofício' })
      .expect(404);
  });
});
