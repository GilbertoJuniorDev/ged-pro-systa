import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Arquivo, NivelAcesso } from '@ged/database';
import type { AdicionalNoAcesso } from '../../acesso/departamentos-adicionais';
import { NivelAcessoCascataService, type AlteracaoNivelAcesso } from '../../nivel-acesso/nivel-acesso-cascata.service';
import {
  ARQUIVO_REPOSITORY,
  type IArquivoRepository,
  type UpdateArquivoData,
} from '../interfaces/arquivo-repository.interface';

/** Só as partes que mudam. */
export interface MudancaDeArquivo {
  readonly dados?: UpdateArquivoData;
  readonly departamentosAdicionais?: readonly AdicionalNoAcesso[];
  readonly nivelAcesso?: NivelAcesso;
}

/** Grava o que muda num Arquivo de uma vez: se uma parte falha, nenhuma fica. Quem chama já conferiu tudo. */
@Injectable()
export class AtualizarArquivoUseCase {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(ARQUIVO_REPOSITORY) private readonly arquivoRepository: IArquivoRepository,
    private readonly nivelAcessoCascata: NivelAcessoCascataService,
  ) {}

  /** O Arquivo com os `dados` novos, se vieram, e o que a cascata alterou. */
  execute(
    id: string,
    { dados, departamentosAdicionais, nivelAcesso }: MudancaDeArquivo,
  ): Promise<{ readonly arquivo?: Arquivo; readonly alteracoesEmCascata: readonly AlteracaoNivelAcesso[] }> {
    return this.dataSource.transaction(async (manager) => {
      if (departamentosAdicionais) await this.arquivoRepository.syncAdicionais(id, departamentosAdicionais, manager);
      const arquivo = dados && (await this.arquivoRepository.update(id, dados, manager));
      const alteracoesEmCascata = nivelAcesso
        ? await this.nivelAcessoCascata.aplicarAoArquivo(id, nivelAcesso, manager)
        : [];
      return { arquivo, alteracoesEmCascata };
    });
  }
}
