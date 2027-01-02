import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Ato,
  ClasseDepartment,
  Department,
  Document,
  DocumentAccessDepartment,
  Dossie,
  ListagemEliminacao,
  UserDepartment,
} from '@ged/database';
import { USOS_DO_DEPARTAMENTO, type DepartamentoEmUsoDetails, type UsoDoDepartamento } from '@ged/types';

type Vinculada =
  | typeof UserDepartment
  | typeof Arquivo
  | typeof Dossie
  | typeof Document
  | typeof DocumentAccessDepartment
  | typeof ArquivoDepartment
  | typeof ClasseDepartment
  | typeof Ato
  | typeof ListagemEliminacao;

/** Onde cada uso se grava: toda tabela com `departamento_id`. Uma nova entra aqui. */
const ONDE: Readonly<Record<UsoDoDepartamento, readonly Vinculada[]>> = {
  PESSOAS: [UserDepartment],
  ARQUIVOS: [Arquivo],
  DOSSIES: [Dossie],
  DOCUMENTOS: [Document],
  COMPARTILHAMENTOS: [DocumentAccessDepartment, ArquivoDepartment],
  CLASSES: [ClasseDepartment],
  ATOS: [Ato, ListagemEliminacao],
};

/**
 * Remove o departamento que nada usa, sem mudar mais nada. A linha fica travada desde a conferência: o que
 * se esteja gravando nele termina antes dela, ou espera e não acha mais o departamento.
 */
@Injectable()
export class RemoverDepartamentoUseCase {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  execute(id: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      const departamento = await manager.findOne(Department, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!departamento) throw new NotFoundException('Departamento não encontrado');

      const usos = await usosDe(manager, departamento.id);
      if (usos.length > 0) {
        const nomes = usos.map((uso) => USOS_DO_DEPARTAMENTO[uso]).join('; ');
        throw new ConflictException({
          message: `Este departamento está em uso e não pode ser removido. Há: ${nomes}.`,
          details: { usos } satisfies DepartamentoEmUsoDetails,
        });
      }
      await manager.delete(Department, departamento.id);
    });
  }
}

// Pelo total verdadeiro, com o que quem pede não vê: por isso nenhuma regra de acesso entra aqui.
async function usosDe(manager: EntityManager, departamentoId: string): Promise<UsoDoDepartamento[]> {
  const usos: UsoDoDepartamento[] = [];
  for (const uso of Object.keys(ONDE) as UsoDoDepartamento[]) {
    for (const entidade of ONDE[uso]) {
      if (await manager.existsBy(entidade, { departamentoId })) {
        usos.push(uso);
        break;
      }
    }
  }
  return usos;
}
