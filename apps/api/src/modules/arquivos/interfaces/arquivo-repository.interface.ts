import type { EntityManager } from 'typeorm';
import type { DepartamentoAdicionalDto } from '@ged/types';
import type { Acesso } from '../../acesso/acesso';
import type { AdicionalNoAcesso } from '../../acesso/departamentos-adicionais';
import type { Arquivo, ArquivoStatus, NivelAcesso, SuporteArquivo } from '@ged/database';

export const ARQUIVO_REPOSITORY = 'ARQUIVO_REPOSITORY';

export interface ArquivoQueryFilter {
  readonly departamentoId?: string;
  readonly status?: ArquivoStatus;
  readonly ano?: number;
  readonly nivelAcesso?: readonly NivelAcesso[];
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
  // Arquivos guardados num destes locais do Endereçamento (um local e seus sublocais).
  readonly enderecamentoIds?: readonly string[];
}

/** O filtro com quem o pede: só entram os Arquivos que a pessoa vê. */
export interface ConsultaDeArquivos extends ArquivoQueryFilter {
  readonly acesso: Acesso;
}

// Dossiês de um Arquivo, para um usuário. `temDossies` inclui os que `visiveis` não conta, sem
// dizer quantos são: o Arquivo não pode ser removido enquanto houver algum.
export interface DossiesNoArquivo {
  readonly visiveis: number;
  readonly temDossies: boolean;
}

export interface PaginatedArquivos {
  readonly data: Arquivo[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface UpdateArquivoData {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  readonly responsavelId?: string | null;
  readonly dataAbertura?: string;
  readonly status?: ArquivoStatus;
  readonly dataEncerramento?: Date | null;
  readonly encerradoPorId?: string | null;
}

// Versão de Temporalidade a fixar nos documentos da Fase Corrente de um Dossiê.
export interface FixacaoTemporalidade {
  readonly dossieId: string;
  readonly temporalidadeId: string;
}

export interface EncerramentoArquivo {
  readonly dataEncerramento: Date;
  readonly encerradoPorId: string;
  // Uma por Dossiê aberto do Arquivo com Classe e Temporalidade vigente.
  readonly fixacoes: readonly FixacaoTemporalidade[];
}

export interface DossieDoArquivo {
  readonly id: string;
  readonly classeId: string | null;
}

// Usuário ativo que pode responder por um Arquivo.
export interface ResponsavelArquivo {
  readonly id: string;
  readonly nome: string;
}

// Departamento com que se pode compartilhar um Arquivo.
export interface DepartamentoParaCompartilhar {
  readonly id: string;
  readonly nome: string;
}

export interface IArquivoRepository {
  findAll(filter: ConsultaDeArquivos): Promise<PaginatedArquivos>;
  // Total do mesmo filtro da listagem; página e limite são ignorados.
  count(filter: ConsultaDeArquivos): Promise<number>;
  findById(id: string): Promise<Arquivo | null>;
  // Dentre estes Arquivos, os que estão encerrados.
  findIdsEncerrados(ids: readonly string[]): Promise<string[]>;
  // Com `manager`, na transação dele.
  update(id: string, data: UpdateArquivoData, manager?: EntityManager): Promise<Arquivo>;
  delete(id: string): Promise<void>;
  // Os departamentos adicionais, por nome.
  findAdicionais(arquivoId: string): Promise<DepartamentoAdicionalDto[]>;
  // Versão em lote de findAdicionais — evita 1 query por linha ao listar uma página.
  // Chaves ausentes do Map significam "sem departamentos adicionais".
  findAdicionaisByArquivos(arquivoIds: readonly string[]): Promise<Map<string, DepartamentoAdicionalDto[]>>;
  // Ficam só estes, cada um com o seu tipo. Com `manager`, na transação dele.
  syncAdicionais(arquivoId: string, adicionais: readonly AdicionalNoAcesso[], manager?: EntityManager): Promise<void>;
  // Conta por Arquivo os Dossiês que a pessoa vê, só os do departamento se ele vier. Chaves
  // ausentes do Map significam nenhum Dossiê.
  countDossiesByArquivo(
    arquivoIds: readonly string[],
    acesso: Acesso,
    departamentoId?: string,
  ): Promise<Map<string, DossiesNoArquivo>>;
  // Dossiês ainda abertos do Arquivo: o encerramento do Arquivo passa a valer para eles.
  findDossiesAbertos(arquivoId: string): Promise<DossieDoArquivo[]>;
  // Encerra o Arquivo e aplica as fixações de Temporalidade numa única transação.
  encerrar(id: string, encerramento: EncerramentoArquivo): Promise<Arquivo>;
  // Algum documento de um Dossiê do Arquivo já saiu da Fase Corrente?
  temDocumentoForaDaFaseCorrente(arquivoId: string): Promise<boolean>;
  // Algum documento de um Dossiê do Arquivo, mesmo na Lixeira, que a pessoa não vê?
  temDocumentoOculto(arquivoId: string, acesso: Acesso): Promise<boolean>;
  // Usuário ativo com este id, ou null. `departamentoIds` restringe a usuários vinculados a
  // algum destes departamentos; null = sem restrição (quem acessa todos). O Super Admin só entra com
  // `comSuperAdmin`: quando quem pede também é um.
  findResponsavel(
    id: string,
    departamentoIds: readonly string[] | null,
    comSuperAdmin: boolean,
  ): Promise<ResponsavelArquivo | null>;
  // Usuários ativos, por nome: as opções de responsável (mesma restrição de findResponsavel).
  findResponsaveisDisponiveis(
    departamentoIds: readonly string[] | null,
    comSuperAdmin: boolean,
  ): Promise<ResponsavelArquivo[]>;
}
