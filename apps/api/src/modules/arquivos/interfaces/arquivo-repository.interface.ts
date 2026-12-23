import type { Arquivo, ArquivoStatus, NivelAcesso, SuporteArquivo } from '@ged/database';

export interface ArquivoQueryFilter {
  readonly departamentoId?: string;
  readonly status?: ArquivoStatus;
  readonly ano?: number;
  readonly nivelAcesso?: readonly NivelAcesso[];
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
  // Quando definido, restringe a listagem aos arquivos visíveis a um usuário não-privilegiado
  // (dono OU vinculado via arquivo_departments). Ausente = papel privilegiado, sem restrição.
  readonly allowedDepartamentoIds?: readonly string[];
  // Arquivos guardados num destes locais do Endereçamento (um local e seus sublocais).
  readonly enderecamentoIds?: readonly string[];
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

export interface IArquivoRepository {
  findAll(filter: ArquivoQueryFilter): Promise<PaginatedArquivos>;
  // Total do mesmo filtro da listagem; página e limite são ignorados.
  count(filter: ArquivoQueryFilter): Promise<number>;
  findById(id: string): Promise<Arquivo | null>;
  // Dentre estes Arquivos, os que estão encerrados.
  findIdsEncerrados(ids: readonly string[]): Promise<string[]>;
  update(id: string, data: UpdateArquivoData): Promise<Arquivo>;
  delete(id: string): Promise<void>;
  findDepartamentoIds(arquivoId: string): Promise<string[]>;
  // Versão em lote de findDepartamentoIds — evita 1 query por linha ao listar uma página.
  // Chaves ausentes do Map significam "sem departamentos vinculados".
  findDepartamentoIdsByArquivos(arquivoIds: readonly string[]): Promise<Map<string, string[]>>;
  syncDepartamentos(arquivoId: string, departamentoIds: readonly string[]): Promise<void>;
  // Conta os Dossiês visíveis por Arquivo (null = sem restrição). Chaves ausentes do Map
  // significam nenhum Dossiê.
  countDossiesByArquivo(
    arquivoIds: readonly string[],
    allowedDepartamentoIds: readonly string[] | null,
  ): Promise<Map<string, DossiesNoArquivo>>;
  // Dossiês ainda abertos do Arquivo: o encerramento do Arquivo passa a valer para eles.
  findDossiesAbertos(arquivoId: string): Promise<DossieDoArquivo[]>;
  // Encerra o Arquivo e aplica as fixações de Temporalidade numa única transação.
  encerrar(id: string, encerramento: EncerramentoArquivo): Promise<Arquivo>;
  // Algum documento de um Dossiê do Arquivo já saiu da Fase Corrente?
  temDocumentoForaDaFaseCorrente(arquivoId: string): Promise<boolean>;
  // Usuário ativo com este id, ou null. `departamentoIds` restringe a usuários vinculados a
  // algum destes departamentos; null = sem restrição (papel privilegiado).
  findResponsavel(
    id: string,
    departamentoIds: readonly string[] | null,
  ): Promise<ResponsavelArquivo | null>;
  // Usuários ativos, por nome: as opções de responsável (mesma restrição de findResponsavel).
  findResponsaveisDisponiveis(departamentoIds: readonly string[] | null): Promise<ResponsavelArquivo[]>;
}
