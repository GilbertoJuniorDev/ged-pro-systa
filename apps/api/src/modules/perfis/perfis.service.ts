import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Perfil } from '@ged/database';
import type { ConcessaoDto } from '@ged/types';
import { DarPerfisService } from './concessao/dar-perfis.service';
import type { IPerfilRepository } from './interfaces/perfil-repository.interface';

export const PERFIL_REPOSITORY = 'PERFIL_REPOSITORY';

@Injectable()
export class PerfisService {
  constructor(
    @Inject(PERFIL_REPOSITORY)
    private readonly perfilRepository: IPerfilRepository,
    private readonly darPerfis: DarPerfisService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  findAll(): Promise<Perfil[]> {
    return this.perfilRepository.findAll();
  }

  /** O que a pessoa pode conceder, para a tela desabilitar o resto e dizer por quê. */
  concessao(usuarioId: string): Promise<ConcessaoDto> {
    return this.darPerfis.concessao(this.dataSource.manager, usuarioId);
  }
}
