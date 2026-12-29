import { ForbiddenException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { MODO_USO, ROLE } from '@ged/database';
import type { ModoUso } from '@ged/database';
import type { Subscription, UserDepartment } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { UserDepartmentsService } from '../user-departments/user-departments.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { DashboardService } from './dashboard.service';
import { DASHBOARD_REPOSITORY } from './interfaces/dashboard-repository.interface';
import type { IDashboardRepository } from './interfaces/dashboard-repository.interface';
import { acessoDoToken, contaDoTokenEm } from '../../../test/fakes/acesso.fakes';

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeUserDepartment = (departamentoId: string): UserDepartment =>
  ({ departamentoId }) as UserDepartment;

// Papel privilegiado, sem departamento escolhido.
const TUDO = { acesso: acessoDoToken(makeJwtPayload()), accessScope: null, departamentoId: undefined };

describe('DashboardService', () => {
  let service: DashboardService;
  let dashboardRepository: jest.Mocked<IDashboardRepository>;
  let userDepartmentsService: jest.Mocked<Pick<UserDepartmentsService, 'findByUserId'>>;
  let subscriptionService: jest.Mocked<Pick<SubscriptionService, 'findSingletonOrNull'>>;
  let modoUso: ModoUso;
  let departamentos: readonly string[];

  const vincularA = (...ids: string[]) => {
    departamentos = ids;
    userDepartmentsService.findByUserId.mockResolvedValue(ids.map(makeUserDepartment));
  };

  const stubAllCounts = () => {
    dashboardRepository.countTotal.mockResolvedValue(10);
    dashboardRepository.countByFase.mockResolvedValue({ corrente: 7, intermediaria: 3, permanente: 0 });
    dashboardRepository.countByNivelAcesso.mockResolvedValue({
      publico: 5,
      restrito: 4,
      sigiloso: 1,
    });
    dashboardRepository.countByDestinacaoFinal.mockResolvedValue({
      guardaPermanente: 6,
      eliminacao: 4,
    });
    dashboardRepository.countByClasse.mockResolvedValue({
      classes: [{ classeId: 'c-1', codigo: '010.1', nome: 'Notas fiscais', total: 8 }],
      semClasse: 2,
    });
    dashboardRepository.countByTipoDocumental.mockResolvedValue({
      tipos: [{ tipoDocumentalId: 't-1', nome: 'Contrato', total: 9 }],
      semTipo: 1,
    });
    dashboardRepository.countArquivos.mockResolvedValue(3);
    dashboardRepository.countPendentesClassificacao.mockResolvedValue(1);
    dashboardRepository.countAptosTransferencia.mockResolvedValue(2);
    dashboardRepository.countAguardandoDestinacao.mockResolvedValue(4);
    dashboardRepository.countVencidos.mockResolvedValue(6);
    dashboardRepository.sumArmazenamentoBytes.mockResolvedValue(2048);
    dashboardRepository.sumArmazenamentoEmpresaBytes.mockResolvedValue(9000);
    dashboardRepository.countCriadosPorMes.mockResolvedValue([]);
  };

  beforeEach(async () => {
    dashboardRepository = {
      countTotal: jest.fn(),
      countByFase: jest.fn(),
      countByNivelAcesso: jest.fn(),
      countByDestinacaoFinal: jest.fn(),
      countByClasse: jest.fn(),
      countByTipoDocumental: jest.fn(),
      countArquivos: jest.fn(),
      countPendentesClassificacao: jest.fn(),
      countAptosTransferencia: jest.fn(),
      countAguardandoDestinacao: jest.fn(),
      countVencidos: jest.fn(),
      sumArmazenamentoBytes: jest.fn(),
      sumArmazenamentoEmpresaBytes: jest.fn(),
      countCriadosPorMes: jest.fn(),
      countPorDepartamento: jest.fn(),
      countUsuariosAtivos: jest.fn(),
      countDepartamentos: jest.fn(),
    };
    userDepartmentsService = { findByUserId: jest.fn() };
    subscriptionService = { findSingletonOrNull: jest.fn(async () => null) };
    modoUso = MODO_USO.GED;
    departamentos = [];

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: DASHBOARD_REPOSITORY, useValue: dashboardRepository },
        { provide: UserDepartmentsService, useValue: userDepartmentsService },
        contaDoTokenEm(() => departamentos),
        { provide: SubscriptionService, useValue: subscriptionService },
        {
          provide: ModoUsoService,
          useValue: { obterModoAtual: jest.fn(async () => ({ modoUso, modoAlteradoEm: null })) },
        },
      ],
    }).compile();

    service = module.get(DashboardService);
  });

  describe('getSummary', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('resolves scope to null and calls every repository method unscoped for a privileged (ADMIN) user', async () => {
      stubAllCounts();

      await service.getSummary(makeJwtPayload({ role: ROLE.ADMIN }));

      expect(userDepartmentsService.findByUserId).not.toHaveBeenCalled();
      expect(dashboardRepository.countTotal).toHaveBeenCalledWith(TUDO);
      expect(dashboardRepository.countByFase).toHaveBeenCalledWith(TUDO);
      expect(dashboardRepository.countByNivelAcesso).toHaveBeenCalledWith(TUDO);
      expect(dashboardRepository.countByDestinacaoFinal).toHaveBeenCalledWith(TUDO);
      expect(dashboardRepository.countAptosTransferencia).toHaveBeenCalledWith(TUDO);
      expect(dashboardRepository.sumArmazenamentoBytes).toHaveBeenCalledWith(TUDO);
      expect(dashboardRepository.countCriadosPorMes).toHaveBeenCalledWith(TUDO, expect.any(String));
    });

    it('resolves scope to null for a SUPER_ADMIN user as well', async () => {
      stubAllCounts();

      const superAdmin = makeJwtPayload({ role: ROLE.SUPER_ADMIN });
      await service.getSummary(superAdmin);

      expect(userDepartmentsService.findByUserId).not.toHaveBeenCalled();
      expect(dashboardRepository.countTotal).toHaveBeenCalledWith({ ...TUDO, acesso: acessoDoToken(superAdmin) });
    });

    it("resolves a non-privileged (VIEWER) user's departamentos and calls repository methods with that scope", async () => {
      stubAllCounts();
      vincularA('dept-1', 'dept-2');

      const viewer = makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER });
      await service.getSummary(viewer);

      const expectedScope = {
        acesso: acessoDoToken(viewer, ['dept-1', 'dept-2']),
        accessScope: { userId: 'viewer-1', userDepartamentoIds: ['dept-1', 'dept-2'] },
        departamentoId: undefined,
      };
      expect(userDepartmentsService.findByUserId).toHaveBeenCalledWith('viewer-1');
      expect(dashboardRepository.countTotal).toHaveBeenCalledWith(expectedScope);
      expect(dashboardRepository.countByFase).toHaveBeenCalledWith(expectedScope);
      expect(dashboardRepository.countByNivelAcesso).toHaveBeenCalledWith(expectedScope);
      expect(dashboardRepository.countByDestinacaoFinal).toHaveBeenCalledWith(expectedScope);
      expect(dashboardRepository.countAptosTransferencia).toHaveBeenCalledWith(expectedScope);
      expect(dashboardRepository.sumArmazenamentoBytes).toHaveBeenCalledWith(expectedScope);
      expect(dashboardRepository.countCriadosPorMes).toHaveBeenCalledWith(
        expectedScope,
        expect.any(String),
      );
    });

    it('maps the repository counts into the GED summary (ciclo de vida KPIs) verbatim', async () => {
      stubAllCounts();

      const result = await service.getSummary(makeJwtPayload({ role: ROLE.ADMIN }));

      expect(result).toEqual(
        expect.objectContaining({
          modoUso: 'GED',
          totalArquivos: 3,
          totalDocumentos: 10,
          armazenamentoTotalBytes: 2048,
          itensPendentesClassificacao: 1,
          documentosAptosTransferencia: 2,
          documentosAguardandoDestinacao: 4,
          documentosPorFase: { corrente: 7, intermediaria: 3, permanente: 0 },
          documentosPorNivelAcesso: { publico: 5, restrito: 4, sigiloso: 1 },
          documentosPorDestinacaoFinal: { guardaPermanente: 6, eliminacao: 4 },
          documentosPorClasse: [{ classeId: 'c-1', codigo: '010.1', nome: 'Notas fiscais', total: 8 }],
          documentosSemClasse: 2,
        }),
      );
      expect(result).toMatchObject({ documentosVencidos: 6 });
      expect(result).not.toHaveProperty('documentosPorTipoDocumental');
    });

    describe('com departamento', () => {
      const viewer = makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER });

      it('recusa um departamento a que o usuário não está vinculado, sem contar nada', async () => {
        stubAllCounts();
        vincularA('dept-1');

        await expect(service.getSummary(viewer, 'dept-2')).rejects.toThrow(
          new ForbiddenException('Você não tem acesso a este departamento'),
        );
        expect(dashboardRepository.countTotal).not.toHaveBeenCalled();
      });

      it.each([
        ['usuário vinculado', viewer, { userId: 'viewer-1', userDepartamentoIds: ['dept-1', 'dept-2'] }],
        ['ADMIN', makeJwtPayload({ role: ROLE.ADMIN }), null],
      ])('conta só o departamento, no alcance do %s', async (_quem, user, accessScope) => {
        stubAllCounts();
        vincularA('dept-1', 'dept-2');

        await service.getSummary(user, 'dept-2');

        const filtro = { acesso: acessoDoToken(user, user.role === ROLE.ADMIN ? [] : departamentos), accessScope, departamentoId: 'dept-2' };
        for (const metodo of [
          'countTotal',
          'countArquivos',
          'countByFase',
          'countByNivelAcesso',
          'countByDestinacaoFinal',
          'countByClasse',
          'countPendentesClassificacao',
          'countAptosTransferencia',
          'countAguardandoDestinacao',
          'countVencidos',
          'sumArmazenamentoBytes',
        ] as const) {
          expect(dashboardRepository[metodo]).toHaveBeenCalledWith(filtro);
        }
        expect(dashboardRepository.countCriadosPorMes).toHaveBeenCalledWith(filtro, expect.any(String));
      });
    });

    it.each([
      ['50 GB contratados', { armazenamentoContratado: 50 }, 50 * 1024 ** 3],
      ['limite não informado', { armazenamentoContratado: null }, null],
      ['limite zero', { armazenamentoContratado: 0 }, null],
      ['sem assinatura', null, null],
    ])('informa o armazenamento da empresa inteira: %s', async (_caso, assinatura, contratadoBytes) => {
      stubAllCounts();
      subscriptionService.findSingletonOrNull.mockResolvedValue(assinatura as Subscription | null);

      const result = await service.getSummary(makeJwtPayload({ role: ROLE.ADMIN }), 'dept-1');

      expect(result.armazenamentoEmpresa).toEqual({ usadoBytes: 9000, contratadoBytes });
    });

    it('no modo RED devolve Vencidos e Confidenciais (Restritos + Sigilosos), sem KPIs de ciclo de vida', async () => {
      modoUso = MODO_USO.RED;
      stubAllCounts();

      const result = await service.getSummary(makeJwtPayload({ role: ROLE.ADMIN }));

      expect(result).toEqual(
        expect.objectContaining({
          modoUso: 'RED',
          totalArquivos: 3,
          totalDocumentos: 10,
          armazenamentoTotalBytes: 2048,
          documentosVencidos: 6,
          documentosConfidenciais: 5,
          documentosPorTipoDocumental: [{ tipoDocumentalId: 't-1', nome: 'Contrato', total: 9 }],
          documentosSemTipoDocumental: 1,
        }),
      );
      expect(result).not.toHaveProperty('documentosPorClasse');
      expect(result).not.toHaveProperty('documentosPorFase');
      expect(result).not.toHaveProperty('documentosAptosTransferencia');
      expect(dashboardRepository.countAptosTransferencia).not.toHaveBeenCalled();
      expect(dashboardRepository.countByFase).not.toHaveBeenCalled();
    });

    it('fills missing months with total: 0 across the last 6 months including the current month', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-16T12:00:00.000Z'));
      stubAllCounts();
      dashboardRepository.countCriadosPorMes.mockResolvedValue([
        { mes: '2026-07', total: 4 },
        { mes: '2026-05', total: 2 },
      ]);

      const result = await service.getSummary(makeJwtPayload({ role: ROLE.ADMIN }));

      expect(result.documentosCriadosPorMes).toEqual([
        { mes: '2026-02', total: 0 },
        { mes: '2026-03', total: 0 },
        { mes: '2026-04', total: 0 },
        { mes: '2026-05', total: 2 },
        { mes: '2026-06', total: 0 },
        { mes: '2026-07', total: 4 },
      ]);
    });

    it.each([
      ['2026-07-16T12:00:00.000Z', '2026-02'],
      // 31/07 às 21h30 em São Paulo: em UTC já é agosto.
      ['2026-08-01T00:30:00.000Z', '2026-02'],
      ['2026-01-15T12:00:00.000Z', '2025-08'],
    ])('requests documentosCriadosPorMes from 5 months before the month of São Paulo (%s)', async (agora, desdeMes) => {
      jest.useFakeTimers().setSystemTime(new Date(agora));
      stubAllCounts();

      await service.getSummary(makeJwtPayload({ role: ROLE.ADMIN }));

      expect(dashboardRepository.countCriadosPorMes).toHaveBeenCalledWith(TUDO, desdeMes);
    });
  });

  describe('getAdminSummary', () => {
    it('assembles documentosPorDepartamento, totalUsuariosAtivos and totalDepartamentos counting the Documentos for who asks', async () => {
      dashboardRepository.countPorDepartamento.mockResolvedValue([
        { departamentoId: 'dept-1', departamentoNome: 'Financeiro', totalDocumentos: 12 },
      ]);
      dashboardRepository.countUsuariosAtivos.mockResolvedValue(8);
      dashboardRepository.countDepartamentos.mockResolvedValue(3);

      const result = await service.getAdminSummary(makeJwtPayload());

      expect(dashboardRepository.countPorDepartamento).toHaveBeenCalledWith(TUDO.acesso);
      expect(dashboardRepository.countUsuariosAtivos).toHaveBeenCalledWith();
      expect(dashboardRepository.countDepartamentos).toHaveBeenCalledWith();
      expect(userDepartmentsService.findByUserId).not.toHaveBeenCalled();
      expect(result).toEqual({
        documentosPorDepartamento: [
          { departamentoId: 'dept-1', departamentoNome: 'Financeiro', totalDocumentos: 12 },
        ],
        totalUsuariosAtivos: 8,
        totalDepartamentos: 3,
      });
    });
  });
});
