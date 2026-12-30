import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Arquivo, Department } from '@ged/database';
import type { UpdateDepartmentData } from '../interfaces/department-repository.interface';
import { assertResponsavel } from '../responsavel';

/**
 * Altera o departamento com a linha travada: a sigla entra no código dos Arquivos, e quem cria um
 * (`CreateArquivoUseCase`) espera por esta trava ou a faz esperar.
 */
@Injectable()
export class AtualizarDepartamentoUseCase {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  execute(id: string, data: UpdateDepartmentData): Promise<Department> {
    return this.dataSource.transaction(async (manager) => {
      const atual = await manager.findOne(Department, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!atual) throw new NotFoundException('Departamento não encontrado');

      // Qualquer Arquivo conta, também o encerrado e o que quem pede não vê.
      if (data.sigla !== undefined && data.sigla !== atual.sigla) {
        if (await manager.existsBy(Arquivo, { departamentoId: atual.id })) {
          throw new ConflictException('A sigla não muda depois do primeiro Arquivo do departamento');
        }
      }
      // Quem já era o Responsável continua, ainda que desativado depois.
      if (data.responsavelId && data.responsavelId.toLowerCase() !== atual.responsavelId) {
        await assertResponsavel(manager, data.responsavelId);
      }

      await manager.update(Department, atual.id, { ...data });
      return manager.findOneOrFail(Department, { where: { id: atual.id }, relations: { responsavel: true } });
    });
  }
}
