import type { AcaoNoArquivo, DepartamentoAdicionalDto } from '@ged/types';
import type { Arquivo, ArquivoStatus, NivelAcesso, SuporteArquivo } from '@ged/database';
import type { DossiesNoArquivo, ResponsavelArquivo } from '../interfaces/arquivo-repository.interface';

export interface ArquivoResponseInput {
  readonly arquivo: Arquivo;
  readonly departamentosAdicionais: readonly DepartamentoAdicionalDto[];
  // Ausente = nenhum Dossiê.
  readonly dossies: DossiesNoArquivo | undefined;
  readonly acoes: readonly AcaoNoArquivo[];
}

// Coluna date: o Postgres devolve 'YYYY-MM-DD'; em memória pode chegar Date.
function dataIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export class ArquivoResponseDto {
  readonly id: string;
  readonly codigo: string;
  readonly ano: number;
  readonly sequencia: number;
  readonly nome: string;
  readonly descricao: string | null;
  readonly status: ArquivoStatus;
  readonly nivelAcesso: NivelAcesso;
  readonly dataEncerramento: Date | null;
  readonly encerradoPorId: string | null;
  readonly enderecamentoId: string | null;
  readonly suporte: SuporteArquivo;
  readonly responsavel: ResponsavelArquivo | null;
  readonly dataAbertura: string;
  readonly departamentoId: string;
  readonly departamentoNome: string;
  readonly departamentosAdicionais: readonly DepartamentoAdicionalDto[];
  readonly dossiesCount: number;
  readonly temDossies: boolean;
  // O que quem pediu pode fazer nele.
  readonly acoes: readonly AcaoNoArquivo[];
  readonly departamentoInativo: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor({ arquivo, departamentosAdicionais, dossies, acoes }: ArquivoResponseInput) {
    this.id = arquivo.id;
    this.codigo = arquivo.codigo;
    this.ano = arquivo.ano;
    this.sequencia = arquivo.sequencia;
    this.nome = arquivo.nome;
    this.descricao = arquivo.descricao;
    this.status = arquivo.status;
    this.nivelAcesso = arquivo.nivelAcesso;
    this.dataEncerramento = arquivo.dataEncerramento;
    this.encerradoPorId = arquivo.encerradoPorId;
    this.enderecamentoId = arquivo.enderecamentoId;
    this.suporte = arquivo.suporte;
    this.responsavel = arquivo.responsavel
      ? { id: arquivo.responsavel.id, nome: arquivo.responsavel.name }
      : null;
    this.dataAbertura = dataIso(arquivo.dataAbertura);
    this.departamentoId = arquivo.departamentoId;
    this.departamentoNome = arquivo.departamento.nome;
    this.departamentosAdicionais = departamentosAdicionais;
    this.dossiesCount = dossies?.visiveis ?? 0;
    this.temDossies = dossies?.temDossies ?? false;
    this.acoes = acoes;
    this.departamentoInativo = arquivo.departamento.isActive === false;
    this.createdAt = arquivo.createdAt;
    this.updatedAt = arquivo.updatedAt;
  }
}
