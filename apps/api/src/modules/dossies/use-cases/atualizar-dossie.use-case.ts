import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Dossie, NivelAcesso } from '@ged/database';
import { NivelAcessoCascataService, type AlteracaoNivelAcesso } from '../../nivel-acesso/nivel-acesso-cascata.service';
import {
  DOSSIE_REPOSITORY,
  type IDossieRepository,
  type UpdateDossieData,
} from '../interfaces/dossie-repository.interface';

/** Só as partes que mudam. */
export interface MudancaDeDossie {
  readonly dados?: UpdateDossieData;
  readonly classificacao?: { readonly classeId: string; readonly temporalidadeId: string | null };
  readonly nivelAcesso?: NivelAcesso;
}

/** Grava o que muda num Dossiê de uma vez: se uma parte falha, nenhuma fica. Quem chama já conferiu tudo. */
@Injectable()
export class AtualizarDossieUseCase {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(DOSSIE_REPOSITORY) private readonly dossieRepository: IDossieRepository,
    private readonly nivelAcessoCascata: NivelAcessoCascataService,
  ) {}

  /** O Dossiê com os `dados` novos, se vieram, e o que a cascata alterou. */
  execute(
    id: string,
    { dados, classificacao, nivelAcesso }: MudancaDeDossie,
  ): Promise<{ readonly dossie?: Dossie; readonly alteracoesEmCascata: readonly AlteracaoNivelAcesso[] }> {
    return this.dataSource.transaction(async (manager) => {
      if (classificacao) {
        await this.dossieRepository.reclassificar(id, classificacao.classeId, classificacao.temporalidadeId, manager);
      }
      const dossie = dados && (await this.dossieRepository.update(id, dados, manager));
      const alteracoesEmCascata = nivelAcesso
        ? await this.nivelAcessoCascata.aplicarAoDossie(id, nivelAcesso, manager)
        : [];
      return { dossie, alteracoesEmCascata };
    });
  }
}
