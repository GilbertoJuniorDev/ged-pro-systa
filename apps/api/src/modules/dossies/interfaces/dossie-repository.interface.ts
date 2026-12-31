import type { EntityManager } from 'typeorm';
import type { Dossie, DossieStatus, NivelAcesso } from '@ged/database';
import type { Acesso } from '../../acesso/acesso';

export const DOSSIE_REPOSITORY = 'DOSSIE_REPOSITORY';

export interface CreateDossieData {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly departamentoId: string;
  readonly arquivoId?: string | null;
  readonly classeId?: string | null;
  readonly nivelAcesso?: NivelAcesso;
  readonly interessadoNome?: string | null;
  readonly interessadoDocumento?: string | null;
}

export interface UpdateDossieData {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly arquivoId?: string | null;
  readonly interessadoNome?: string | null;
  readonly interessadoDocumento?: string | null;
}

export interface EncerramentoDossie {
  readonly dataEncerramento: Date;
  readonly temporalidadeId: string | null;
}

export interface DossieQueryFilter {
  readonly departamentoId?: string;
  readonly arquivoId?: string;
  // Quando true, restringe a listagem a dossiês sem arquivo (arquivoId IS NULL).
  readonly semArquivo?: boolean;
  readonly status?: DossieStatus;
  readonly classeId?: string;
  // Quando true, só dossiês sem Classe (fila Classificar documentos).
  readonly semClasse?: boolean;
  // Quando true, só dossiês com Classe.
  readonly comClasse?: boolean;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

/** O filtro com quem o pede: só entram os Dossiês que a pessoa vê. */
export interface ConsultaDeDossies extends DossieQueryFilter {
  readonly acesso: Acesso;
}

export interface PaginatedDossies {
  readonly data: Dossie[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface IDossieRepository {
  // Cada Dossiê vem com o seu Arquivo, se a pessoa o vê.
  findAll(filter: ConsultaDeDossies): Promise<PaginatedDossies>;
  // Total do mesmo filtro da listagem; página e limite são ignorados.
  count(filter: ConsultaDeDossies): Promise<number>;
  findById(id: string): Promise<Dossie | null>;
  create(data: CreateDossieData): Promise<Dossie>;
  // Com `manager`, na transação dele.
  update(id: string, data: UpdateDossieData, manager?: EntityManager): Promise<Dossie>;
  // Exclui o Dossiê e, na mesma transação, devolve os seus documentos à fila Classificar
  // documentos: sem Dossiê, sem Classe e sem a versão de Temporalidade que vinha dele.
  // `semClasseDesde`: dia em que os documentos perdem a Classe do Dossiê; `null` se ele não tinha.
  delete(id: string, semClasseDesde: Date | null): Promise<void>;
  // Troca a Classe do Dossiê e fixa nos seus documentos a versão de Temporalidade
  // informada (a vigente da nova Classe), numa única transação (a de `manager`, se vier). A versão do próprio
  // Dossiê volta a nula: ela só é fixada no encerramento.
  reclassificar(id: string, classeId: string, temporalidadeId: string | null, manager?: EntityManager): Promise<void>;
  // Algum documento do Dossiê já saiu da Fase Corrente (Intermediária ou Permanente)?
  temDocumentoForaDaFaseCorrente(id: string): Promise<boolean>;
  // Algum documento do Dossiê, mesmo na Lixeira, que a pessoa não vê?
  temDocumentoOculto(id: string, acesso: Acesso): Promise<boolean>;
  // Encerra o Dossiê e, numa única transação, fixa nele e nos seus documentos da Fase
  // Corrente a versão de Temporalidade informada (a vigente da Classe; null = sem versão
  // a fixar, e os documentos ficam como estão).
  encerrar(id: string, encerramento: EncerramentoDossie): Promise<Dossie>;
  // Reabre: limpa a data de encerramento (a contagem por ENCERRAMENTO_DOSSIE para) e a
  // versão do Dossiê, que volta a ser fixada só no próximo encerramento. Os documentos
  // mantêm a versão fixada.
  reabrir(id: string): Promise<Dossie>;
  // Conta por dossiê os documentos que a pessoa vê.
  // Chaves ausentes do Map significam contagem 0.
  countDocumentsByDossie(
    dossieIds: readonly string[],
    acesso: Acesso,
  ): Promise<Map<string, number>>;
}
