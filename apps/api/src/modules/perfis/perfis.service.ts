import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Perfil } from '@ged/database';
import type { AlterarPerfilInput, ConcessaoDto, CriarPerfilInput, EdicaoDePerfisDto } from '@ged/types';
import { DarPerfisService } from './concessao/dar-perfis.service';
import { EditarPerfisService, type AlteracaoDePerfil } from './edicao/editar-perfis.service';
import type { IPerfilRepository } from './interfaces/perfil-repository.interface';
import { pessoasPorPerfil } from './pessoas-por-perfil';

export const PERFIL_REPOSITORY = 'PERFIL_REPOSITORY';

@Injectable()
export class PerfisService {
  constructor(
    @Inject(PERFIL_REPOSITORY)
    private readonly perfilRepository: IPerfilRepository,
    private readonly darPerfis: DarPerfisService,
    private readonly editarPerfis: EditarPerfisService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  findAll(): Promise<Perfil[]> {
    return this.perfilRepository.findAll();
  }

  /** Quantas pessoas têm cada perfil; ausente, ninguém. */
  pessoas(): Promise<ReadonlyMap<string, number>> {
    return pessoasPorPerfil(this.dataSource.manager);
  }

  criar(autorId: string, dados: CriarPerfilInput): Promise<Perfil> {
    return this.editarPerfis.criar(autorId, dados);
  }

  alterar(autorId: string, id: string, dados: AlterarPerfilInput): Promise<AlteracaoDePerfil> {
    return this.editarPerfis.alterar(autorId, id, dados);
  }

  remover(autorId: string, id: string): Promise<Perfil> {
    return this.editarPerfis.remover(autorId, id);
  }

  /** O que a pessoa pode conceder, para a tela desabilitar o resto e dizer por quê. */
  concessao(usuarioId: string): Promise<ConcessaoDto> {
    return this.darPerfis.concessao(this.dataSource.manager, usuarioId);
  }

  /** Quais perfis a pessoa pode alterar e quais permissões pode marcar neles. */
  edicao(usuarioId: string): Promise<EdicaoDePerfisDto> {
    return this.editarPerfis.edicao(this.dataSource.manager, usuarioId);
  }
}
