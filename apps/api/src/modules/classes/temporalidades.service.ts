import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { IClasseRepository } from './interfaces/classe-repository.interface';
import type {
  ITemporalidadeRepository,
  TemporalidadeRecord,
} from './interfaces/temporalidade-repository.interface';
import type { PublishTemporalidadeDto } from './dto/publish-temporalidade.dto';
import { CLASSE_REPOSITORY, TEMPORALIDADE_REPOSITORY } from './classes.service';

export { TEMPORALIDADE_REPOSITORY };

function hojeUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

@Injectable()
export class TemporalidadesService {
  constructor(
    @Inject(TEMPORALIDADE_REPOSITORY)
    private readonly temporalidadeRepository: ITemporalidadeRepository,
    @Inject(CLASSE_REPOSITORY)
    private readonly classeRepository: IClasseRepository,
  ) {}

  async findHistorico(classeId: string): Promise<TemporalidadeRecord[]> {
    await this.assertClasseExiste(classeId);
    return this.temporalidadeRepository.findByClasse(classeId);
  }

  // Publica uma nova versão; as anteriores ficam intactas no histórico.
  async publish(
    classeId: string,
    data: PublishTemporalidadeDto,
    usuarioId: string,
  ): Promise<TemporalidadeRecord> {
    await this.assertClasseExiste(classeId);
    if ((await this.classeRepository.countFilhas(classeId)) > 0) {
      throw new BadRequestException('Só Classe folha aceita Temporalidade');
    }
    return this.temporalidadeRepository.publish({
      classeId,
      prazoCorrente: data.prazoCorrente,
      prazoIntermediario: data.prazoIntermediario,
      unidade: data.unidade,
      eventoInicio: data.eventoInicio,
      destinacao: data.destinacao,
      baseLegal: data.baseLegal ?? null,
      observacao: data.observacao ?? null,
      vigenteDesde: data.vigenteDesde ?? hojeUtc(),
      criadoPor: usuarioId,
    });
  }

  private async assertClasseExiste(classeId: string): Promise<void> {
    const classe = await this.classeRepository.findById(classeId);
    if (!classe) {
      throw new NotFoundException('Classe não encontrada');
    }
  }
}
