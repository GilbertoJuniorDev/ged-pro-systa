import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { JwtPayload } from '@ged/types';
import type {
  ITemporalidadeRepository,
  TemporalidadeRecord,
} from './interfaces/temporalidade-repository.interface';
import type { PublishTemporalidadeDto } from './dto/publish-temporalidade.dto';
import { ClassesService, TEMPORALIDADE_REPOSITORY } from './classes.service';

export { TEMPORALIDADE_REPOSITORY };

function hojeUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

@Injectable()
export class TemporalidadesService {
  constructor(
    @Inject(TEMPORALIDADE_REPOSITORY)
    private readonly temporalidadeRepository: ITemporalidadeRepository,
    private readonly classesService: ClassesService,
  ) {}

  async findHistorico(classeId: string, user: JwtPayload): Promise<TemporalidadeRecord[]> {
    // Classe restrita fora do escopo do usuário responde 404, como a própria Classe.
    await this.classesService.findOne(classeId, user);
    return this.temporalidadeRepository.findByClasse(classeId);
  }

  // Publica uma nova versão; as anteriores ficam intactas no histórico.
  async publish(
    classeId: string,
    data: PublishTemporalidadeDto,
    usuarioId: string,
  ): Promise<TemporalidadeRecord> {
    const classe = await this.classesService.findOne(classeId);
    if (!classe.folha) {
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
}
