import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { TipoAto } from '@ged/types';
import { anoNoFusoDaInstancia } from '@ged/utils';

export interface Numero {
  readonly ano: number;
  readonly sequencia: number;
}

/** NN/AAAA */
export const numeroPorExtenso = ({ ano, sequencia }: Numero): string => `${String(sequencia).padStart(2, '0')}/${ano}`;

@Injectable()
export class NumeracaoRepository {
  // Como em protocolo_sequencias: a linha fica travada até o fim da transação do ato. Se ela falhar, o
  // número volta com ela, sem buracos.
  async proximo(manager: EntityManager, tipo: TipoAto | 'ELIMINACAO', agora: Date): Promise<Numero> {
    const ano = anoNoFusoDaInstancia(agora);
    const linhas: { ultima_sequencia: number }[] = await manager.query(
      `INSERT INTO gestao_sequencias (tipo, ano, ultima_sequencia) VALUES ($1, $2, 1)
       ON CONFLICT (tipo, ano) DO UPDATE SET ultima_sequencia = gestao_sequencias.ultima_sequencia + 1
       RETURNING ultima_sequencia`,
      [tipo, ano],
    );
    const [linha] = linhas;
    if (!linha) throw new Error(`Falha ao numerar ${tipo} de ${ano}`);
    return { ano, sequencia: linha.ultima_sequencia };
  }
}
