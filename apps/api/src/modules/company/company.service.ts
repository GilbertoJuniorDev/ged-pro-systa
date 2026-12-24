import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Company, ModoUso } from '@ged/database';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type {
  ICompanyRepository,
  UpsertCompanyData,
} from './interfaces/company-repository.interface';

export const COMPANY_REPOSITORY = 'COMPANY_REPOSITORY';

@Injectable()
export class CompanyService {
  constructor(
    @Inject(COMPANY_REPOSITORY)
    private readonly companyRepository: ICompanyRepository,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getSingleton(): Promise<Company> {
    const company = await this.companyRepository.findSingleton();
    if (!company) throw new NotFoundException('Dados da Empresa ainda não cadastrados');
    return company;
  }

  findSingletonOrNull(): Promise<Company | null> {
    return this.companyRepository.findSingleton();
  }

  /** Grava só o Modo de uso — regras e auditoria da troca ficam em `ModoUsoService.trocar`. */
  alterarModoUso(id: string, modoUso: ModoUso, modoAlteradoEm: Date): Promise<Company> {
    return this.companyRepository.alterarModoUso(id, modoUso, modoAlteradoEm);
  }

  async upsert(
    requesterId: string,
    data: UpsertCompanyData,
  ): Promise<Company> {
    const existing = await this.companyRepository.findSingleton();

    if (!existing && (await this.cnpjConflictExists(data.cnpj))) {
      throw new ConflictException('CNPJ já cadastrado');
    }

    const saved = await this.companyRepository.upsert(data);

    await this.auditLogsService.log({
      usuarioId: requesterId,
      acao: existing ? 'company.updated' : 'company.created',
      entidade: 'company',
      entidadeId: saved.id,
      dadosAnteriores: existing
        ? { id: existing.id, cnpj: existing.cnpj, razaoSocial: existing.razaoSocial, nomeFantasia: existing.nomeFantasia, matriz: existing.matriz }
        : null,
      dadosNovos: { id: saved.id, cnpj: saved.cnpj, razaoSocial: saved.razaoSocial, nomeFantasia: saved.nomeFantasia, matriz: saved.matriz },
    });

    return saved;
  }

  private async cnpjConflictExists(_cnpj: string): Promise<boolean> {
    // Singleton: there is no other row to conflict with.
    // Mantido para clareza/extensibilidade futura.
    return false;
  }
}
