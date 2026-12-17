import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { TipoDocumental } from '@ged/database';
import { TiposDocumentaisService } from './tipos-documentais.service';
import type { ITipoDocumentalRepository } from './interfaces/tipo-documental-repository.interface';

const makeTipo = (overrides: Partial<TipoDocumental> = {}): TipoDocumental =>
  ({ id: 'tipo-1', nome: 'Ofício', descricao: null, isActive: true, ...overrides }) as TipoDocumental;

describe('TiposDocumentaisService', () => {
  let repository: jest.Mocked<ITipoDocumentalRepository>;
  let service: TiposDocumentaisService;

  beforeEach(() => {
    repository = {
      findAll: jest.fn().mockResolvedValue([makeTipo()]),
      findById: jest.fn(async (id: string) => (id === 'tipo-1' ? makeTipo() : null)),
      findByNome: jest.fn().mockResolvedValue(null),
      create: jest.fn(async (data) => makeTipo({ ...data, id: 'novo' })),
      update: jest.fn(async (id, data) => makeTipo({ ...data, id })),
      delete: jest.fn().mockResolvedValue(undefined),
      emUsoPorDocumentos: jest.fn().mockResolvedValue(false),
    };
    service = new TiposDocumentaisService(repository);
  });

  it('should throw NotFoundException for an unknown Tipo documental', async () => {
    await expect(service.findOne('x')).rejects.toThrow(NotFoundException);
  });

  describe('assertSelecionavel', () => {
    it('should accept an active Tipo documental', async () => {
      await expect(service.assertSelecionavel('tipo-1')).resolves.toBeUndefined();
    });

    it('should refuse an inactive or unknown Tipo documental with 400', async () => {
      repository.findById.mockResolvedValueOnce(makeTipo({ isActive: false }));
      await expect(service.assertSelecionavel('tipo-1')).rejects.toThrow(BadRequestException);
      await expect(service.assertSelecionavel('x')).rejects.toThrow(BadRequestException);
    });
  });

  describe('create', () => {
    it('should create with the trimmed nome', async () => {
      await service.create({ nome: '  Memorando  ' });
      expect(repository.create).toHaveBeenCalledWith({ nome: 'Memorando' });
    });

    it('should refuse a duplicated nome', async () => {
      repository.findByNome.mockResolvedValue(makeTipo());
      await expect(service.create({ nome: 'ofício' })).rejects.toThrow(ConflictException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should allow keeping its own nome', async () => {
      repository.findByNome.mockResolvedValue(makeTipo());
      await service.update('tipo-1', { nome: ' Ofício ' });
      expect(repository.update).toHaveBeenCalledWith('tipo-1', { nome: 'Ofício' });
    });

    it('should refuse the nome of another Tipo documental', async () => {
      repository.findByNome.mockResolvedValue(makeTipo({ id: 'tipo-2' }));
      await expect(service.update('tipo-1', { nome: 'Memorando' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('should pass other fields through when the nome is not sent', async () => {
      await service.update('tipo-1', { isActive: false });
      expect(repository.update).toHaveBeenCalledWith('tipo-1', { isActive: false });
    });
  });

  describe('remove', () => {
    it('should remove a Tipo documental not in use', async () => {
      await service.remove('tipo-1');
      expect(repository.delete).toHaveBeenCalledWith('tipo-1');
    });

    it('should refuse removing a Tipo documental in use', async () => {
      repository.emUsoPorDocumentos.mockResolvedValue(true);
      await expect(service.remove('tipo-1')).rejects.toThrow(ConflictException);
      expect(repository.delete).not.toHaveBeenCalled();
    });
  });
});
