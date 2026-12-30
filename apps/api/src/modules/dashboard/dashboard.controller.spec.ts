import { Test, type TestingModule } from '@nestjs/testing';
import { ROLE } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { PermissaoDaEmpresaGuard } from '../acesso/exige-permissao';
import { DashboardController } from './dashboard.controller';
import { ContaAtualService } from '../acesso/conta-atual.service';
import { DashboardService } from './dashboard.service';
import { DashboardSummaryGedResponseDto } from './dto/dashboard-summary-response.dto';
import { DashboardAdminSummaryResponseDto } from './dto/dashboard-admin-summary-response.dto';

const makeJwtPayload = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.ADMIN,
  ...overrides,
});

const makeSummaryDto = (): DashboardSummaryGedResponseDto =>
  new DashboardSummaryGedResponseDto({
    totalArquivos: 3,
    totalDocumentos: 10,
    armazenamentoTotalBytes: 2048,
    armazenamentoEmpresa: { usadoBytes: 4096, contratadoBytes: null },
    documentosVencidos: 0,
    itensPendentesClassificacao: 1,
    documentosAptosTransferencia: 2,
    documentosAguardandoDestinacao: 0,
    documentosPorFase: { corrente: 7, intermediaria: 3, permanente: 0 },
    documentosPorNivelAcesso: { publico: 5, restrito: 4, sigiloso: 1 },
    documentosPorDestinacaoFinal: { guardaPermanente: 6, eliminacao: 4 },
    documentosPorClasse: [{ classeId: 'c-1', codigo: '010.1', nome: 'Notas fiscais', total: 8 }],
    documentosSemClasse: 2,
    documentosCriadosPorMes: [{ mes: '2026-07', total: 4 }],
  });

const makeAdminSummaryDto = (): DashboardAdminSummaryResponseDto =>
  new DashboardAdminSummaryResponseDto({
    documentosPorDepartamento: [
      { departamentoId: 'dept-1', departamentoNome: 'Financeiro', totalDocumentos: 12 },
    ],
    totalUsuariosAtivos: 8,
    totalDepartamentos: 3,
  });

describe('DashboardController', () => {
  let controller: DashboardController;
  let dashboardService: jest.Mocked<Pick<DashboardService, 'getSummary' | 'getAdminSummary'>>;

  beforeEach(async () => {
    dashboardService = {
      getSummary: jest.fn(),
      getAdminSummary: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [
        { provide: DashboardService, useValue: dashboardService },
        { provide: ContaAtualService, useValue: {} },
      ],
    })
      .overrideGuard(PermissaoDaEmpresaGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(DashboardController);
  });

  describe('summary', () => {
    it("returns the scoped summary for the current user", async () => {
      const dto = makeSummaryDto();
      dashboardService.getSummary.mockResolvedValue(dto);
      const user = makeJwtPayload({ sub: 'viewer-1', role: ROLE.VIEWER });

      const result = await controller.summary({ departamentoId: 'dept-1' }, user);

      expect(dashboardService.getSummary).toHaveBeenCalledWith(user, 'dept-1');
      expect(result).toEqual(dto);
    });
  });

  describe('adminSummary', () => {
    it('returns the admin-only summary, counted for who asks', async () => {
      const dto = makeAdminSummaryDto();
      dashboardService.getAdminSummary.mockResolvedValue(dto);

      const user = makeJwtPayload();
      const result = await controller.adminSummary(user);

      expect(dashboardService.getAdminSummary).toHaveBeenCalledWith(user);
      expect(result).toEqual(dto);
    });
  });
});
