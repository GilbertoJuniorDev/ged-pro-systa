import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export const PROTOCOLO_REPOSITORY = 'PROTOCOLO_REPOSITORY';

export interface IProtocoloRepository {
  // Próxima sequência do ano, dentro da transação do Protocolar. Precisa ser atômica:
  // protocolos simultâneos nunca recebem o mesmo número.
  proximaSequencia(ano: number, manager: EntityManager): Promise<number>;
}

@Injectable()
export class ProtocoloRepository implements IProtocoloRepository {
  // O upsert trava a linha do ano até o commit da transação do Protocolar: o próximo
  // Protocolar do mesmo ano espera e lê o valor já incrementado. Se a transação falhar,
  // o incremento volta junto (sem buracos na numeração).
  async proximaSequencia(ano: number, manager: EntityManager): Promise<number> {
    const rows: unknown = await manager.query(
      `INSERT INTO "protocolo_sequencias" ("ano", "ultima_sequencia") VALUES ($1, 1)
       ON CONFLICT ("ano") DO UPDATE
         SET "ultima_sequencia" = "protocolo_sequencias"."ultima_sequencia" + 1
       RETURNING "ultima_sequencia"`,
      [ano],
    );
    const sequencia = Array.isArray(rows) ? Number(rows[0]?.ultima_sequencia) : NaN;
    if (!Number.isInteger(sequencia)) {
      throw new Error(`Falha ao gerar a sequência de protocolo do ano ${ano}`);
    }
    return sequencia;
  }
}
