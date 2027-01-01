import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { MODO_USO } from '@ged/database';
import type { Company } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { CompanyService } from '../company/company.service';
import { ModoUsoService } from './modo-uso.service';

const superAdmin: JwtPayload = { sub: 'user-1', email: 'u@ged.local', superAdmin: true };
const admin: JwtPayload = { ...superAdmin, superAdmin: false };
const contexto = { ipCliente: '127.0.0.1', userAgent: 'jest' };

const makeCompany = (overrides: Partial<Company> = {}): Company =>
  ({ id: 'company-1', modoUso: MODO_USO.GED, modoAlteradoEm: null, ...overrides }) as Company;

describe('ModoUsoService', () => {
  let companyService: jest.Mocked<Pick<CompanyService, 'findSingletonOrNull' | 'alterarModoUso'>>;
  let auditLogsService: { log: jest.Mock };
  let service: ModoUsoService;
  const existsBy = jest.fn();

  beforeEach(() => {
    companyService = {
      findSingletonOrNull: jest.fn().mockResolvedValue(makeCompany()),
      alterarModoUso: jest.fn(async (_id: string, modoUso, modoAlteradoEm: Date) =>
        makeCompany({ modoUso, modoAlteradoEm }),
      ),
    };
    auditLogsService = { log: jest.fn().mockResolvedValue(undefined) };
    existsBy.mockReset().mockResolvedValue(false);
    service = new ModoUsoService(
      companyService as unknown as CompanyService,
      auditLogsService as unknown as AuditLogsService,
      { manager: { existsBy } } as unknown as DataSource,
    );
  });

  describe('obterModoAtual / permite', () => {
    it('should treat an instance without Company as GED', async () => {
      companyService.findSingletonOrNull.mockResolvedValue(null);

      await expect(service.obterModoAtual()).resolves.toEqual({
        modoUso: MODO_USO.GED,
        modoAlteradoEm: null,
      });
      await expect(service.permite([MODO_USO.RED])).resolves.toBe(false);
    });

    it('should answer with the modo of the Company', async () => {
      companyService.findSingletonOrNull.mockResolvedValue(makeCompany({ modoUso: MODO_USO.RED }));

      await expect(service.permite([MODO_USO.RED])).resolves.toBe(true);
      await expect(service.permite([MODO_USO.GED])).resolves.toBe(false);
    });
  });

  describe('trocar', () => {
    it('should require the Company to exist', async () => {
      companyService.findSingletonOrNull.mockResolvedValue(null);

      await expect(service.trocar(MODO_USO.RED, superAdmin, contexto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should refuse switching to the modo already in use', async () => {
      await expect(service.trocar(MODO_USO.GED, superAdmin, contexto)).rejects.toThrow(
        new ConflictException('A instância já está no modo GED'),
      );
    });

    it('should not go to RED while a Listagem de eliminação is in progress', async () => {
      existsBy.mockResolvedValue(true);

      await expect(service.trocar(MODO_USO.RED, superAdmin, contexto)).rejects.toThrow(/Listagem de eliminação em andamento/);
      expect(companyService.alterarModoUso).not.toHaveBeenCalled();
    });

    it('should let only the Super Admin switch from GED to RED', async () => {
      await expect(service.trocar(MODO_USO.RED, admin, contexto)).rejects.toThrow(
        ForbiddenException,
      );
      expect(companyService.alterarModoUso).not.toHaveBeenCalled();
    });

    it('should let an ADMIN switch from RED to GED and audit the change', async () => {
      companyService.findSingletonOrNull.mockResolvedValue(makeCompany({ modoUso: MODO_USO.RED }));

      const atual = await service.trocar(MODO_USO.GED, admin, contexto);

      expect(atual.modoUso).toBe(MODO_USO.GED);
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'TROCAR_MODO_USO',
          entidadeId: 'company-1',
          dadosAnteriores: { modoUso: MODO_USO.RED, modoAlteradoEm: null },
          dadosNovos: expect.objectContaining({ modoUso: MODO_USO.GED }),
        }),
      );
    });
  });
});
