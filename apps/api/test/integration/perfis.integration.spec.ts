import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { APP_GUARD, Reflector } from '@nestjs/core';
import type { Perfil } from '@ged/database';
import { PERFIL_PRONTO } from '@ged/types';
import { JwtStrategy } from '@/modules/auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from '@/common/filters/http-exception.filter';
import { TransformInterceptor } from '@/common/interceptors/transform.interceptor';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { DarPerfisService } from '@/modules/perfis/concessao/dar-perfis.service';
import { EditarPerfisService } from '@/modules/perfis/edicao/editar-perfis.service';
import { PerfisController } from '@/modules/perfis/perfis.controller';
import { PerfisService, PERFIL_REPOSITORY } from '@/modules/perfis/perfis.service';
import { bancoComPermissoes, contaDoToken } from '../fakes/acesso.fakes';

const JWT_SECRET = 'test-jwt-secret-key-32-characters!!';

const CONSULTA: Perfil = {
  id: PERFIL_PRONTO.CONSULTA,
  nome: 'Consulta',
  escopo: 'DEPARTAMENTO',
  descricao: 'Vê e baixa os documentos do departamento, sem alterar nada.',
  permissoes: ['VISUALIZAR', 'BAIXAR'],
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

describe('Perfis (integration)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const listar = (quem?: 'administrador' | 'systa' | 'usuario') => {
    const pedido = request(app.getHttpServer()).get('/perfis');
    if (!quem) return pedido;
    return pedido.set(
      'Authorization',
      `Bearer ${jwtService.sign({ sub: quem, email: 'u@ged.local' })}`,
    );
  };

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET })] }),
        PassportModule,
        JwtModule.register({ secret: JWT_SECRET }),
      ],
      controllers: [PerfisController],
      providers: [
        PerfisService,
        DarPerfisService,
        { provide: EditarPerfisService, useValue: {} },
        { provide: AuditLogsService, useValue: {} },
        bancoComPermissoes({ administrador: ['GERENCIAR_USUARIOS_PERFIS'], systa: 'SUPER_ADMIN', usuario: [] }),
        { provide: PERFIL_REPOSITORY, useValue: { findAll: () => Promise.resolve([CONSULTA]) } },
        JwtStrategy,
        contaDoToken,
        Reflector,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => new JwtAuthGuard(reflector),
          inject: [Reflector],
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(['administrador', 'systa'] as const)('should list the perfis and what each one allows to %s', async (quem) => {
    const { body } = await listar(quem).expect(200);

    expect(body.data).toEqual([
      {
        id: PERFIL_PRONTO.CONSULTA,
        nome: 'Consulta',
        escopo: 'DEPARTAMENTO',
        descricao: 'Vê e baixa os documentos do departamento, sem alterar nada.',
        permissoes: ['VISUALIZAR', 'BAIXAR'],
        pessoas: 0,
      },
    ]);
  });

  it('should refuse a common user, and anyone not logged in', async () => {
    await listar('usuario').expect(403);
    await listar().expect(401);
  });
});
