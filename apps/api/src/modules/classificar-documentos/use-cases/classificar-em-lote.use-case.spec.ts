import type { DataSource, EntityManager } from 'typeorm';
import { Document, DocumentAccessDepartment, Dossie } from '@ged/database';
import { ClassificarEmLoteUseCase } from './classificar-em-lote.use-case';

describe('ClassificarEmLoteUseCase', () => {
  let manager: { find: jest.Mock; findOne: jest.Mock; update: jest.Mock; delete: jest.Mock; findOneOrFail: jest.Mock };
  let transaction: jest.Mock;
  let useCase: ClassificarEmLoteUseCase;

  beforeEach(() => {
    manager = {
      find: jest.fn().mockResolvedValue([{ id: 'dept-1', isActive: true }]),
      findOne: jest.fn(async (entity: unknown, { where }: { where: { id: string } }) => ({
        id: where.id, classeId: null, departamentoId: where.id === 'sem-dept' ? null : 'dept-1',
        ...(entity === Dossie ? { status: 'ABERTO' } : { dossieId: null, fase: 'CORRENTE', excluidoEm: null }),
      })),
      update: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
      findOneOrFail: jest.fn(async (entity: unknown, { where }: { where: { id: string } }) => ({
        id: where.id,
        tipo: entity === Dossie ? 'dossie' : 'documento',
      })),
    };
    transaction = jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
      cb(manager as unknown as EntityManager),
    );
    useCase = new ClassificarEmLoteUseCase({ transaction } as unknown as DataSource);
  });

  it('should write every Dossiê and Documento of the lote in a single transaction', async () => {
    await useCase.execute({
      dossies: [{ id: 'dossie-1', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: 't-1' }],
      documentos: [
        { id: 'sem-dept', departamentoId: null, classeId: 'classe-1', temporalidadeId: 't-1', recebeDepartamentoId: 'dept-1' },
      ],
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(manager.update).toHaveBeenCalledWith(Dossie, 'dossie-1', {
      classeId: 'classe-1',
      temporalidadeId: null,
    });
    expect(manager.update).toHaveBeenCalledWith(
      Document,
      { dossieId: 'dossie-1' },
      { classeId: null, temporalidadeId: 't-1' },
    );
    expect(manager.update).toHaveBeenCalledWith(Document, 'sem-dept', {
      classeId: 'classe-1',
      temporalidadeId: 't-1',
      departamentoId: 'dept-1',
    });
    expect(manager.delete).toHaveBeenCalledWith(DocumentAccessDepartment, { documentId: 'sem-dept', departamentoId: 'dept-1' });
  });

  it('should not touch the departamento of a Documento that already has one', async () => {
    await useCase.execute({
      dossies: [],
      documentos: [{ id: 'doc-1', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: 't-1' }],
    });

    expect(manager.update).toHaveBeenCalledWith(Document, 'doc-1', {
      classeId: 'classe-1',
      temporalidadeId: 't-1',
    });
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('should propagate a failing write so the transaction rolls back the whole lote', async () => {
    manager.update.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('falhou'));

    await expect(
      useCase.execute({
        dossies: [],
        documentos: [
          { id: 'doc-1', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: 't-1' },
          { id: 'doc-2', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: 't-1' },
        ],
      }),
    ).rejects.toThrow('falhou');
  });

  it('should return the items as saved', async () => {
    const resultado = await useCase.execute({
      dossies: [{ id: 'dossie-1', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: null }],
      documentos: [{ id: 'doc-1', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: null }],
    });

    expect(resultado).toEqual({
      dossies: [{ id: 'dossie-1', tipo: 'dossie' }],
      documentos: [{ id: 'doc-1', tipo: 'documento' }],
      sairamDaFila: new Set(),
    });
  });
});
