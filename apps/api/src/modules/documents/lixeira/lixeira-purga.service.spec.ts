import { Logger } from '@nestjs/common';
import type { Document } from '@ged/database';
import type { IDocumentRepository } from '../interfaces/document-repository.interface';
import type { IStorageService } from '../../storage/interfaces/storage.interface';
import type { AuditLogsService } from '../../audit-logs/audit-logs.service';
import { LixeiraPurgaService } from './lixeira-purga.service';

type Linha = Pick<Document, 'id' | 'nome' | 'numeroProtocolo' | 'arquivoChave' | 'nivelAcesso' | 'excluidoEm' | 'motivoExclusao' | 'excluidoPor'>;

function linha(id: string, excluidoEm: Date | null): Linha {
  return {
    id,
    nome: `Doc ${id}`,
    numeroProtocolo: `2026/00000${id}`,
    arquivoChave: `chave-${id}`,
    nivelAcesso: 'RESTRITO',
    excluidoEm,
    motivoExclusao: excluidoEm ? 'Erro' : null,
    excluidoPor: excluidoEm ? 'user-1' : null,
  };
}

function expirado(l: Linha | undefined, limite: Date): boolean {
  return l !== undefined && l.excluidoEm !== null && l.excluidoEm < limite;
}

interface Opcoes {
  readonly storageDelete?: jest.Mock;
  // Outra requisição que altera o banco depois da leitura dos vencidos.
  readonly aposLer?: (banco: Map<string, Linha>) => void;
  // Id do Documento que o banco não consegue apagar.
  readonly falhaAoApagar?: string;
}

// Banco em memória com a mesma regra do repositório: na Lixeira antes do limite, tanto ao
// listar quanto no instante de apagar.
function montar(linhas: Linha[], opcoes: Opcoes = {}) {
  const { storageDelete = jest.fn().mockResolvedValue(undefined), aposLer, falhaAoApagar } = opcoes;
  const banco = new Map(linhas.map((l) => [l.id, l]));
  const repo = {
    findNomes: jest.fn(),
    atualizarSePedidoPendente: jest.fn(),
    findExpiradosNaLixeira: async (limite: Date) => {
      const lidos = [...banco.values()].filter((l) => expirado(l, limite)) as Document[];
      aposLer?.(banco);
      return lidos;
    },
    apagarSeExpirado: async (id: string, limite: Date) => {
      if (id === falhaAoApagar) throw new Error('conexão perdida');
      const atual = banco.get(id);
      if (!expirado(atual, limite)) return null;
      banco.delete(id);
      return atual?.nivelAcesso ?? null;
    },
  } as unknown as IDocumentRepository;
  const storage = { delete: storageDelete } as unknown as IStorageService;
  const auditLog = jest.fn().mockResolvedValue(undefined);
  const audit = { log: auditLog } as unknown as AuditLogsService;
  return { banco, storageDelete, auditLog, service: new LixeiraPurgaService(repo, storage, audit) };
}

const AGORA = new Date('2026-12-31T03:00:00Z');

describe('LixeiraPurgaService.purgar', () => {
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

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
      { storageDelete },
    );

    await expect(service.purgar(AGORA)).resolves.toBe(2);
    expect(banco.size).toBe(0);
  });

  it.each([
    ['restored', null],
    ['restored and excluded again', new Date('2026-12-31T02:59:59Z')],
  ])(
    'should keep a Documento, its Conteúdo and the Auditoria untouched when it was %s after the expired ones were read',
    async (_caso, excluidoEm) => {
      const { banco, storageDelete, auditLog, service } = montar(
        [linha('1', new Date('2026-10-01T00:00:00Z')), linha('2', new Date('2026-10-02T00:00:00Z'))],
        { aposLer: (linhas) => linhas.set('1', linha('1', excluidoEm)) },
      );

      await expect(service.purgar(AGORA)).resolves.toBe(1);

      expect([...banco.keys()]).toEqual(['1']);
      expect(storageDelete.mock.calls).toEqual([['chave-2']]);
      expect(auditLog.mock.calls.map(([registro]) => registro.entidadeId)).toEqual(['2']);
    },
  );

  it('should audit the Nível de acesso of the moment of the purge, not the one read before', async () => {
    const vencido = linha('1', new Date('2026-10-01T00:00:00Z'));
    const { auditLog, service } = montar([vencido], {
      aposLer: (linhas) => linhas.set('1', { ...vencido, nivelAcesso: 'SIGILOSO' }),
    });

    await service.purgar(AGORA);

    expect(auditLog.mock.calls.map(([registro]) => registro.nivelAcesso)).toEqual(['SIGILOSO']);
  });

  it('should log the id and keep purging the others when the banco fails for one', async () => {
    const { banco, storageDelete, auditLog, service } = montar(
      [linha('1', new Date('2026-10-01T00:00:00Z')), linha('2', new Date('2026-10-02T00:00:00Z'))],
      { falhaAoApagar: '1' },
    );

    await expect(service.purgar(AGORA)).resolves.toBe(1);

    expect([...banco.keys()]).toEqual(['1']);
    expect(storageDelete.mock.calls).toEqual([['chave-2']]);
    expect(auditLog.mock.calls.map(([registro]) => registro.entidadeId)).toEqual(['2']);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError.mock.calls[0][0]).toContain('Documento 1');
  });

  it('should log the id and keep purging the others when the Auditoria fails for one', async () => {
    const { auditLog, service } = montar([
      linha('1', new Date('2026-10-01T00:00:00Z')),
      linha('2', new Date('2026-10-02T00:00:00Z')),
    ]);
    auditLog.mockRejectedValueOnce(new Error('conexão perdida'));

    await expect(service.purgar(AGORA)).resolves.toBe(2);

    expect(auditLog).toHaveBeenCalledTimes(2);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError.mock.calls[0][0]).toContain('Documento 1');
  });
});
