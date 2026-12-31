import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { Arquivo, Dossie, type NivelAcesso } from '@ged/database';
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
      await travar(manager, id, dados?.arquivoId);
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

/**
 * O Arquivo em que o Dossiê está, e aquele para onde vai, antes do Dossiê: a mesma ordem da cascata do Arquivo.
 * Sem isso, alterar os dois ao mesmo tempo travaria um no outro.
 */
async function travar(manager: EntityManager, id: string, novoArquivoId: string | null | undefined): Promise<void> {
  const lido = await manager.findOne(Dossie, { where: { id }, select: { id: true, arquivoId: true } });
  const arquivoIds = [lido?.arquivoId, novoArquivoId].flatMap((arquivoId) => arquivoId ?? []);
  if (arquivoIds.length > 0) {
    await manager.find(Arquivo, { where: { id: In(arquivoIds) }, order: { id: 'ASC' }, lock: { mode: 'for_key_share' } });
  }
  const travado = await manager.findOne(Dossie, { where: { id }, lock: { mode: 'pessimistic_write' } });
  if (!lido || !travado) throw new NotFoundException('Dossiê não encontrado');
  if (travado.arquivoId !== lido.arquivoId) {
    throw new ConflictException('Outra pessoa alterou este dossiê agora. Abra-o de novo antes de salvar.');
  }
}
