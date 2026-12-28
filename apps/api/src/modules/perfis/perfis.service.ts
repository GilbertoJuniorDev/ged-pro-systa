import { Inject, Injectable } from '@nestjs/common';
import type { Perfil } from '@ged/database';
import type { IPerfilRepository } from './interfaces/perfil-repository.interface';

export const PERFIL_REPOSITORY = 'PERFIL_REPOSITORY';

@Injectable()
export class PerfisService {
  constructor(
    @Inject(PERFIL_REPOSITORY)
    private readonly perfilRepository: IPerfilRepository,
  ) {}

  findAll(): Promise<Perfil[]> {
    return this.perfilRepository.findAll();
  }
}
