import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { NIVEL_ENDERECAMENTO } from '@ged/database';
import { EnderecamentoService } from './enderecamento.service';
import type {
  EnderecamentoRecord,
  IEnderecamentoRepository,
} from './interfaces/enderecamento-repository.interface';

const makeNo = (overrides: Partial<EnderecamentoRecord> = {}): EnderecamentoRecord => ({
  id: 'sala-1',
  nivel: NIVEL_ENDERECAMENTO.SALA,
  nome: 'Sala 1',
  nomeNormalizado: 'sala 1',
  paiId: 'predio-1',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  ...overrides,
});

const predio = makeNo({ id: 'predio-1', nivel: NIVEL_ENDERECAMENTO.PREDIO, nome: 'Sede', paiId: null });

const erroPg = (code: string): Error => Object.assign(new Error('pg'), { code });

describe('EnderecamentoService', () => {
  let repository: jest.Mocked<IEnderecamentoRepository>;
  let service: EnderecamentoService;

  beforeEach(() => {
    repository = {
      findAll: jest.fn(),
      findById: jest.fn(async (id: string) => (id === 'predio-1' ? predio : id === 'sala-1' ? makeNo() : null)),
      findIrmao: jest.fn().mockResolvedValue(null),
      countFilhos: jest.fn().mockResolvedValue(0),
      countArquivos: jest.fn().mockResolvedValue(0),
      idsDaSubarvore: jest.fn().mockResolvedValue(['sala-1']),
      create: jest.fn(async (data) => makeNo({ ...data, id: 'novo' })),
      update: jest.fn(async (id, data) => makeNo({ ...data, id })),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service = new EnderecamentoService(repository);
  });

  describe('findOne / assertExiste / idsDaSubarvore', () => {
    it('should throw NotFoundException when the local does not exist', async () => {
      await expect(service.findOne('x')).rejects.toThrow(NotFoundException);
    });

    it('should refuse pointing an Arquivo to a missing local with 400', async () => {
      await expect(service.assertExiste('x')).rejects.toThrow(BadRequestException);
      await expect(service.assertExiste('sala-1')).resolves.toBeUndefined();
    });

    it('should return the subtree of an existing local', async () => {
      await expect(service.idsDaSubarvore('sala-1')).resolves.toEqual(['sala-1']);
      await expect(service.idsDaSubarvore('x')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a local with the cleaned and normalized nome', async () => {
      await service.create({ nivel: NIVEL_ENDERECAMENTO.SALA, nome: '  Sala   2 ', paiId: 'predio-1' });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ nivel: NIVEL_ENDERECAMENTO.SALA, paiId: 'predio-1' }),
      );
    });

    it('should refuse a pai that does not exist', async () => {
      await expect(
        service.create({ nivel: NIVEL_ENDERECAMENTO.SALA, nome: 'Sala', paiId: 'x' }),
      ).rejects.toThrow(new BadRequestException('Local pai não encontrado'));
    });

    it('should refuse a pai of an inner nível', async () => {
      await expect(
        service.create({ nivel: NIVEL_ENDERECAMENTO.PREDIO, nome: 'Anexo', paiId: 'sala-1' }),
      ).rejects.toThrow(new BadRequestException('O local pai precisa ser de um nível mais externo'));
    });

    it('should refuse a sibling with the same nome', async () => {
      repository.findIrmao.mockResolvedValue(makeNo({ id: 'outra' }));

      await expect(
        service.create({ nivel: NIVEL_ENDERECAMENTO.SALA, nome: 'Sala 1', paiId: 'predio-1' }),
      ).rejects.toThrow(ConflictException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('should translate a unique violation from a concurrent creation into 409', async () => {
      repository.create.mockRejectedValue(erroPg('23505'));

      await expect(
        service.create({ nivel: NIVEL_ENDERECAMENTO.SALA, nome: 'Sala 9', paiId: 'predio-1' }),
      ).rejects.toThrow(new ConflictException('Já existe um local com esse nome neste nível'));
    });
  });

  describe('update', () => {
    it('should keep the local when it only finds itself as homônimo', async () => {
      repository.findIrmao.mockResolvedValue(makeNo());

      await service.update('sala-1', { nome: 'Sala 1' });

      expect(repository.update).toHaveBeenCalledWith('sala-1', {
        nome: 'Sala 1',
        nomeNormalizado: 'sala 1',
        paiId: 'predio-1',
      });
    });

    it('should refuse renaming to the nome of a sibling', async () => {
      repository.findIrmao.mockResolvedValue(makeNo({ id: 'sala-2' }));

      await expect(service.update('sala-1', { nome: 'Sala 2' })).rejects.toThrow(
        new ConflictException('Já existe um local com esse nome neste nível'),
      );
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('should validate the new pai when moving the local', async () => {
      await expect(service.update('sala-1', { paiId: 'x' })).rejects.toThrow(
        new BadRequestException('Local pai não encontrado'),
      );
    });
  });

  describe('remove', () => {
    it('should remove an empty local', async () => {
      await service.remove('sala-1');
      expect(repository.delete).toHaveBeenCalledWith('sala-1');
    });

    it('should refuse removing a local with sublocais', async () => {
      repository.countFilhos.mockResolvedValue(1);
      await expect(service.remove('sala-1')).rejects.toThrow(ConflictException);
      expect(repository.delete).not.toHaveBeenCalled();
    });

    it('should refuse removing a local holding Arquivos', async () => {
      repository.countArquivos.mockResolvedValue(2);
      await expect(service.remove('sala-1')).rejects.toThrow(ConflictException);
    });

    it('should translate a foreign key violation into 409', async () => {
      repository.delete.mockRejectedValue(erroPg('23503'));
      await expect(service.remove('sala-1')).rejects.toThrow(
        new ConflictException('Não é possível remover: o local está em uso'),
      );
    });

    it('should propagate any other error', async () => {
      repository.delete.mockRejectedValue(new Error('conexão'));
      await expect(service.remove('sala-1')).rejects.toThrow('conexão');
    });
  });
});
