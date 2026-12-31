import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { ComissaoMembro, Company } from '@ged/database';
import type { ConfiguracaoDaAvaliacao } from '@ged/types';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';

/** Vale enquanto a empresa não diz outra coisa, também se ela nem foi cadastrada: nada se elimina antes. */
const PADRAO: ConfiguracaoDaAvaliacao = { comissao: [], editalObrigatorio: true, editalPrazoDias: 30 };

@Injectable()
export class ConfiguracaoDaAvaliacaoService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  /** Dentro de uma transação, passe o `manager` dela. */
  async ler(manager: EntityManager = this.dataSource.manager): Promise<ConfiguracaoDaAvaliacao> {
    const company = await manager.findOne(Company, { where: {} });
    return company ? configuracaoDe(manager, company) : PADRAO;
  }

  async gravar(nova: ConfiguracaoDaAvaliacao, usuarioId: string): Promise<ConfiguracaoDaAvaliacao> {
    const { companyId, antes } = await this.dataSource.transaction(async (manager) => {
      // Travada: duas gravações juntas não misturam as Comissões.
      const company = await manager.findOne(Company, { where: {}, lock: { mode: 'pessimistic_write' } });
      if (!company) throw new ConflictException('Cadastre primeiro os dados da empresa');
      const anterior = await configuracaoDe(manager, company);
      await manager.update(Company, company.id, {
        editalObrigatorio: nova.editalObrigatorio,
        editalPrazoDias: nova.editalPrazoDias,
      });
      await manager.delete(ComissaoMembro, { companyId: company.id });
      await manager.insert(
        ComissaoMembro,
        nova.comissao.map(({ nome, cargo }, ordem) => ({ companyId: company.id, ordem, nome, cargo })),
      );
      return { companyId: company.id, antes: anterior };
    });
    const depois = await this.ler();
    void this.auditLogsService.log({
      usuarioId,
      acao: 'company.avaliacao.updated',
      entidade: 'company',
      entidadeId: companyId,
      dadosAnteriores: { ...antes },
      dadosNovos: { ...nova },
    });
    return depois;
  }
}

async function configuracaoDe(manager: EntityManager, company: Company): Promise<ConfiguracaoDaAvaliacao> {
  const membros = await manager.find(ComissaoMembro, { where: { companyId: company.id }, order: { ordem: 'ASC' } });
  return {
    comissao: membros.map(({ nome, cargo }) => ({ nome, cargo })),
    editalObrigatorio: company.editalObrigatorio,
    editalPrazoDias: company.editalPrazoDias,
  };
}
