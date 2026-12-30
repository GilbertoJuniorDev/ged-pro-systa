import { anoNoFusoDaInstancia } from '@ged/utils';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Arquivo, ArquivoDepartment, Department, NIVEL_ACESSO } from '@ged/database';
import type { NivelAcesso, SuporteArquivo } from '@ged/database';
import type { AdicionalNoAcesso } from '../../acesso/departamentos-adicionais';
import { formatArquivoCodigo } from '../arquivo-codigo';

export interface CreateArquivoData {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly enderecamentoId: string | null;
  readonly suporte: SuporteArquivo;
  readonly responsavelId: string | null;
  readonly dataAbertura: string;
  readonly departamentoId: string;
  // Sem repetir e sem o dono.
  readonly departamentosAdicionais: readonly AdicionalNoAcesso[];
  readonly nivelAcesso?: NivelAcesso;
}

// A alocação de sequência corre dentro da transação, atrás de um advisory lock por
// departamento+ano — serializa criações concorrentes no mesmo par sem lockar a tabela
// inteira. O retry cobre apenas o caso residual de violação de unicidade (23505).
const MAX_RETRIES = 3;

@Injectable()
export class CreateArquivoUseCase {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async execute(data: CreateArquivoData): Promise<Arquivo> {
    const departamentoIds = data.departamentosAdicionais.map((adicional) => adicional.departamentoId);
    if (departamentoIds.length > 0) {
      const found = await this.dataSource.manager.findBy(Department, { id: In(departamentoIds) });
      if (found.length !== departamentoIds.length) {
        throw new BadRequestException(
          'Um ou mais departamentos vinculados não foram encontrados',
        );
      }
    }

    const ano = anoNoFusoDaInstancia();

    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      try {
        return await this.dataSource.transaction(async (manager) => {
          // Lido com trava até gravar: a sigla do código não muda no meio, nem o departamento é removido
          // ou inativado (`AtualizarDepartamentoUseCase`, `RemoverDepartamentoUseCase`).
          const departamento = await manager.findOne(Department, {
            where: { id: data.departamentoId },
            lock: { mode: 'pessimistic_read' },
          });
          if (!departamento) {
            throw new BadRequestException('Departamento não encontrado');
          }
          if (!departamento.isActive) {
            throw new ForbiddenException('Este departamento está inativo e não recebe itens');
          }

          await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
            `arquivos:${data.departamentoId}:${ano}`,
          ]);

          const raw = await manager
            .createQueryBuilder(Arquivo, 'arquivo')
            .select('MAX(arquivo.sequencia)', 'max')
            .where('arquivo.departamento_id = :departamentoId', {
              departamentoId: data.departamentoId,
            })
            .andWhere('arquivo.ano = :ano', { ano })
            .getRawOne<{ max: number | null }>();
          const sequencia = (raw?.max ?? 0) + 1;
          const codigo = formatArquivoCodigo(departamento.sigla, ano, sequencia);

          const arquivo = manager.create(Arquivo, {
            codigo,
            ano,
            sequencia,
            nome: data.nome,
            descricao: data.descricao ?? null,
            enderecamentoId: data.enderecamentoId,
            suporte: data.suporte,
            responsavelId: data.responsavelId,
            dataAbertura: data.dataAbertura,
            departamentoId: data.departamentoId,
            nivelAcesso: data.nivelAcesso ?? NIVEL_ACESSO.RESTRITO,
          });
          const saved = await manager.save(Arquivo, arquivo);

          if (departamentoIds.length > 0) {
            const rows = data.departamentosAdicionais.map(({ departamentoId, tipo }) =>
              manager.create(ArquivoDepartment, { arquivoId: saved.id, departamentoId, tipo }),
            );
            await manager.save(ArquivoDepartment, rows);
          }

          return saved;
        });
      } catch (error) {
        const isUniqueViolation = (error as { code?: string }).code === '23505';
        if (isUniqueViolation && attempt < MAX_RETRIES - 1) {
          continue;
        }
        if (isUniqueViolation) {
          throw new ConflictException(
            'Não foi possível gerar o código do arquivo, tente novamente',
          );
        }
        throw error;
      }
    }

    throw new ConflictException('Não foi possível gerar o código do arquivo, tente novamente');
  }
}
