import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { ListagemEliminacao, MODO_USO } from '@ged/database';
import type { ModoUso } from '@ged/database';
import { STATUS_LISTAGEM, type JwtPayload } from '@ged/types';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CompanyService } from '../company/company.service';

export interface ModoUsoAtual {
  readonly modoUso: ModoUso;
  readonly modoAlteradoEm: Date | null;
}

export interface ContextoRequisicao {
  readonly ipCliente: string | null;
  readonly userAgent: string | null;
}

const LISTAGEM_EM_ANDAMENTO = [STATUS_LISTAGEM.MONTADA, STATUS_LISTAGEM.APROVADA, STATUS_LISTAGEM.EM_EDITAL];

/**
 * Política única de Modo de uso (RED/GED) da instância.
 *
 * É o único lugar da API que responde "esta operação vale no modo atual?".
 * - Rotas inteiras só-GED: marcar com `@SomenteGed()` (ver `exige-modo-uso.decorator.ts`);
 *   o `ModoUsoGuard` global recusa no RED.
 * - Regras dentro de um service (ex.: omitir campos de Fase no RED, exclusão direta
 *   só no RED): injetar `ModoUsoService` e usar `obterModoAtual()` / `permite()`.
 *
 * Sem Company cadastrada a instância é tratada como GED — o comportamento histórico.
 */
@Injectable()
export class ModoUsoService {
  constructor(
    private readonly companyService: CompanyService,
    private readonly auditLogsService: AuditLogsService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async obterModoAtual(): Promise<ModoUsoAtual> {
    const company = await this.companyService.findSingletonOrNull();
    if (!company) return { modoUso: MODO_USO.GED, modoAlteradoEm: null };
    return { modoUso: company.modoUso, modoAlteradoEm: company.modoAlteradoEm };
  }

  /** `true` se o modo atual da instância está entre `modos`. */
  async permite(modos: readonly ModoUso[]): Promise<boolean> {
    const { modoUso } = await this.obterModoAtual();
    return modos.includes(modoUso);
  }

  /**
   * Troca o Modo de uso da instância. A permissão "trocar modo de uso" é checada na rota;
   * aqui fica a regra que não depende dela: GED → RED só o Super Admin (P2), para não
   * abandonar prazos de guarda em andamento. Só o modo é gravado — Classe e Fase dos
   * Documentos/Dossiês ficam intactas para uma eventual volta ao GED; no GED, o que
   * estiver sem Classe aparece na fila Classificar documentos.
   */
  async trocar(
    novoModo: ModoUso,
    autor: JwtPayload,
    contexto: ContextoRequisicao,
  ): Promise<ModoUsoAtual> {
    const company = await this.companyService.findSingletonOrNull();
    if (!company) {
      throw new ConflictException('Cadastre os dados da Empresa antes de trocar o Modo de uso');
    }
    if (company.modoUso === novoModo) {
      throw new ConflictException(`A instância já está no modo ${novoModo}`);
    }
    if (novoModo === MODO_USO.RED && !autor.superAdmin) {
      throw new ForbiddenException('Somente o Super Admin pode trocar o modo GED para RED');
    }
    // No RED não há tela para decidir sobre ela, e os itens dela não mudam enquanto está em andamento.
    if (
      novoModo === MODO_USO.RED &&
      (await this.dataSource.manager.existsBy(ListagemEliminacao, { status: In(LISTAGEM_EM_ANDAMENTO) }))
    ) {
      throw new ConflictException('Há Listagem de eliminação em andamento. Execute-a ou cancele-a antes de trocar para o modo RED');
    }

    const salvo = await this.companyService.alterarModoUso(company.id, novoModo, new Date());

    void this.auditLogsService.log({
      usuarioId: autor.sub,
      acao: 'TROCAR_MODO_USO',
      entidade: 'company',
      entidadeId: company.id,
      ipCliente: contexto.ipCliente,
      userAgent: contexto.userAgent,
      dadosAnteriores: {
        modoUso: company.modoUso,
        modoAlteradoEm: company.modoAlteradoEm?.toISOString() ?? null,
      },
      dadosNovos: {
        modoUso: salvo.modoUso,
        modoAlteradoEm: salvo.modoAlteradoEm?.toISOString() ?? null,
      },
    });

    return { modoUso: salvo.modoUso, modoAlteradoEm: salvo.modoAlteradoEm };
  }
}
