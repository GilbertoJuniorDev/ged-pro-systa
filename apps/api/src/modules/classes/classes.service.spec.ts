import { BadRequestException } from '@nestjs/common';
import { EVENTO_INICIO, UNIDADE_PRAZO, DESTINACAO_FINAL } from '@ged/database';
import type { Department } from '@ged/database';
import type { Repository } from 'typeorm';
import type { UserDepartmentsService } from '../user-departments/user-departments.service';
import { ClassesService } from './classes.service';
import type { ClasseRecord, IClasseRepository } from './interfaces/classe-repository.interface';
import type {
  ITemporalidadeRepository,
  TemporalidadeRecord,
} from './interfaces/temporalidade-repository.interface';

const DEPT_A = 'dept-a';
const DEPT_B = 'dept-b';

function classe(overrides: Partial<ClasseRecord> & Pick<ClasseRecord, 'id'>): ClasseRecord {
  return {
    codigo: overrides.id,
    nome: overrides.id,
    descricao: null,
    isActive: true,
    classeMaeId: null,
    departamentoIds: [],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function temporalidade(classeId: string, versao: number): TemporalidadeRecord {
  return {
    id: `t-${classeId}-${versao}`,
    classeId,
    versao,
    prazoCorrente: 1,
    prazoIntermediario: 1,
    unidade: UNIDADE_PRAZO.ANOS,
    eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
    destinacao: DESTINACAO_FINAL.ELIMINACAO,
    baseLegal: null,
    observacao: null,
    vigenteDesde: '2026-01-01',
    criadoPor: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
}

// Plano: 010 (mãe) > 010.1 (folha, v1 e v2), 020 (folha restrita ao DEPT_B, sem Temporalidade).
function makeService(): ClassesService {
  const classes = [
    classe({ id: '010' }),
    classe({ id: '010.1', classeMaeId: '010' }),
    classe({ id: '020', departamentoIds: [DEPT_B] }),
  ];
  const temporalidades = [temporalidade('010.1', 1), temporalidade('010.1', 2)];
  const classeRepository = {
    findById: async (id: string) => classes.find((c) => c.id === id) ?? null,
    countFilhas: async (id: string) => classes.filter((c) => c.classeMaeId === id).length,
  } as Partial<IClasseRepository> as IClasseRepository;
  const temporalidadeRepository = {
    findByClasse: async (classeId: string) =>
      temporalidades.filter((t) => t.classeId === classeId).sort((a, b) => b.versao - a.versao),
  } as Partial<ITemporalidadeRepository> as ITemporalidadeRepository;
  return new ClassesService(
    classeRepository,
    temporalidadeRepository,
    {} as Repository<Department>,
    {} as UserDepartmentsService,
  );
}

describe('ClassesService.resolverClassificacao', () => {
  it('should fix the vigente (latest) versão of the Temporalidade of a Classe folha', async () => {
    await expect(makeService().resolverClassificacao('010.1', DEPT_A)).resolves.toEqual({
      classeId: '010.1',
      temporalidadeId: 't-010.1-2',
    });
  });

  it('should accept a Classe folha without Temporalidade (no RED a Classe é só categoria)', async () => {
    await expect(makeService().resolverClassificacao('020', DEPT_B)).resolves.toEqual({
      classeId: '020',
      temporalidadeId: null,
    });
  });

  it('should reject a Classe that is not folha', async () => {
    await expect(makeService().resolverClassificacao('010', DEPT_A)).rejects.toThrow(
      new BadRequestException('Só Classe folha recebe Dossiês e Documentos'),
    );
  });

  it('should reject a Classe restricted to other departamentos', async () => {
    await expect(makeService().resolverClassificacao('020', DEPT_A)).rejects.toThrow(
      new BadRequestException('A Classe não está disponível para este departamento'),
    );
  });

  it('should reject an unknown Classe as a bad request', async () => {
    await expect(makeService().resolverClassificacao('999', DEPT_A)).rejects.toThrow(
      new BadRequestException('Classe não encontrada'),
    );
  });
});

describe('ClassesService.temporalidadeVigente', () => {
  it('should return the latest versão, or null when the Classe has none', async () => {
    const service = makeService();
    await expect(service.temporalidadeVigente('010.1')).resolves.toBe('t-010.1-2');
    await expect(service.temporalidadeVigente('020')).resolves.toBeNull();
  });
});
