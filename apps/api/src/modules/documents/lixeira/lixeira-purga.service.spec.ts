import type { Document } from '@ged/database';
import type { IDocumentRepository } from '../interfaces/document-repository.interface';
import type { IStorageService } from '../../storage/interfaces/storage.interface';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { LixeiraPurgaService } from './lixeira-purga.service';

type Linha = Pick<Document, 'id' | 'nome' | 'numeroProtocolo' | 'arquivoChave' | 'excluidoEm' | 'motivoExclusao' | 'excluidoPor'>;

function linha(id: string, excluidoEm: Date | null): Linha {
  return {
    id,
    nome: `Doc ${id}`,
    numeroProtocolo: `2026/00000${id}`,
    arquivoChave: `chave-${id}`,
    excluidoEm,
    motivoExclusao: excluidoEm ? 'Erro' : null,
    excluidoPor: excluidoEm ? 'user-1' : null,
  };
}

// Banco em memória com a mesma regra do repositório: na Lixeira antes do limite.
function montar(linhas: Linha[], storageDelete: jest.Mock = jest.fn().mockResolvedValue(undefined)) {
  const banco = new Map(linhas.map((l) => [l.id, l]));
  const repo = {
    findNomes: jest.fn(),
    atualizarSePedidoPendente: jest.fn(),
    findExpiradosNaLixeira: async (limite: Date) =>
      [...banco.values()].filter((l) => l.excluidoEm !== null && l.excluidoEm < limite) as Document[],
    delete: async (id: string) => {
      banco.delete(id);
    },
  } as unknown as IDocumentRepository;
  const storage = { delete: storageDelete } as unknown as IStorageService;
  const auditLog = jest.fn().mockResolvedValue(undefined);
  const audit = { log: auditLog } as unknown as AuditLogsService;
  return { banco, storageDelete, auditLog, service: new LixeiraPurgaService(repo, storage, audit) };
}

const AGORA = new Date('2026-12-31T03:00:00Z');

describe('LixeiraPurgaService.purgar', () => {
  it('should delete row and Conteúdo of documents more than 30 days in the Lixeira, and audit each', async () => {
    const { banco, storageDelete, auditLog, service } = montar([
      linha('1', new Date('2026-11-30T12:00:00Z')), // 30 dias e 15h
      linha('2', new Date('2026-12-01T04:00:00Z')), // ainda não fez 30 dias
      linha('3', null), // fora da Lixeira
    ]);

    const purgados = await service.purgar(AGORA);

    expect(purgados).toBe(1);
    expect([...banco.keys()]).toEqual(['2', '3']);
    expect(storageDelete).toHaveBeenCalledWith('chave-1');
    expect(storageDelete).toHaveBeenCalledTimes(1);
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: 'PURGAR_DOCUMENTO',
        usuarioId: null,
        entidade: 'Document',
        entidadeId: '1',
        dadosAnteriores: expect.objectContaining({ motivoExclusao: 'Erro', excluidoPor: 'user-1' }),
        dadosNovos: null,
      }),
    );
  });

  it('should keep purging the others when the Storage fails for one', async () => {
    const storageDelete = jest
      .fn()
      .mockRejectedValueOnce(new Error('S3 fora'))
      .mockResolvedValue(undefined);
    const { banco, service } = montar(
      [linha('1', new Date('2026-10-01T00:00:00Z')), linha('2', new Date('2026-10-02T00:00:00Z'))],
      storageDelete,
    );

    await expect(service.purgar(AGORA)).resolves.toBe(2);
    expect(banco.size).toBe(0);
  });
});
