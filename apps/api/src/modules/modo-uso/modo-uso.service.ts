import { Injectable } from '@nestjs/common';
import { MODO_USO } from '@ged/database';
import type { ModoUso } from '@ged/database';
import { CompanyService } from '../company/company.service';

export interface ModoUsoAtual {
  readonly modoUso: ModoUso;
  readonly modoAlteradoEm: Date | null;
}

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
  constructor(private readonly companyService: CompanyService) {}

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
}
