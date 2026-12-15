import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Classe, Temporalidade } from '@ged/database';
import type {
  CreateTemporalidadeData,
  ITemporalidadeRepository,
  TemporalidadeRecord,
} from './interfaces/temporalidade-repository.interface';

function toRecord(t: Temporalidade): TemporalidadeRecord {
  return {
    id: t.id,
    classeId: t.classeId,
    versao: t.versao,
    prazoCorrente: t.prazoCorrente,
    prazoIntermediario: t.prazoIntermediario,
    unidade: t.unidade,
    eventoInicio: t.eventoInicio,
    destinacao: t.destinacao,
    baseLegal: t.baseLegal,
    observacao: t.observacao,
    vigenteDesde: t.vigenteDesde,
    criadoPor: t.criadoPor,
    createdAt: t.createdAt,
  };
}

@Injectable()
export class TemporalidadesRepository implements ITemporalidadeRepository {
  constructor(
    @InjectRepository(Temporalidade)
    private readonly repo: Repository<Temporalidade>,
  ) {}

  async findByClasse(classeId: string): Promise<TemporalidadeRecord[]> {
    const versoes = await this.repo.find({ where: { classeId }, order: { versao: 'DESC' } });
    return versoes.map(toRecord);
  }

  countByClasse(classeId: string): Promise<number> {
    return this.repo.count({ where: { classeId } });
  }

  publish(data: CreateTemporalidadeData): Promise<TemporalidadeRecord> {
    return this.repo.manager.transaction(async (manager) => {
      // Trava a Classe para que publicações concorrentes não disputem o mesmo número.
      await manager
        .createQueryBuilder(Classe, 'classe')
        .setLock('pessimistic_write')
        .where('classe.id = :id', { id: data.classeId })
        .getOne();
      const ultima = await manager.findOne(Temporalidade, {
        where: { classeId: data.classeId },
        order: { versao: 'DESC' },
      });
      const saved = await manager.save(
        manager.create(Temporalidade, {
          classeId: data.classeId,
          versao: (ultima?.versao ?? 0) + 1,
          prazoCorrente: data.prazoCorrente,
          prazoIntermediario: data.prazoIntermediario,
          unidade: data.unidade,
          eventoInicio: data.eventoInicio,
          destinacao: data.destinacao,
          baseLegal: data.baseLegal ?? null,
          observacao: data.observacao ?? null,
          vigenteDesde: data.vigenteDesde,
          criadoPor: data.criadoPor,
        }),
      );
      return toRecord(saved);
    });
  }
}
