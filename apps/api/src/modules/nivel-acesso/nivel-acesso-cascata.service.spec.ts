import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { FindOperator } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import {
  Arquivo,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  NIVEL_ACESSO,
  ROLE,
} from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { NivelAcessoCascataService } from './nivel-acesso-cascata.service';

const admin: JwtPayload = { sub: 'user-1', email: 'u@ged.local', role: ROLE.ADMIN };
const viewer: JwtPayload = { ...admin, role: ROLE.VIEWER };

interface Linhas {
  arquivos: Record<string, unknown>[];
  dossies: Record<string, unknown>[];
  documentos: Record<string, unknown>[];
  liberacoesUsuario: Record<string, unknown>[];
}

function fakeManager(linhas: Linhas): Record<string, jest.Mock> {
  const tabela = (entity: unknown): Record<string, unknown>[] =>
    entity === Arquivo
      ? linhas.arquivos
      : entity === Dossie
        ? linhas.dossies
        : entity === Document
          ? linhas.documentos
          : linhas.liberacoesUsuario;
  return {
    findOne: jest.fn(async (entity: unknown, { where }: { where: { id: string } }) =>
      tabela(entity).find((row) => row['id'] === where.id) ?? null,
    ),
    find: jest.fn(async (entity: unknown, { where }: { where: Record<string, unknown> }) => {
      const [campo, valor] = Object.entries(where)[0] ?? [];
      // In([...]) chega como FindOperator; igualdade simples, como o próprio valor.
      const aceitos: unknown[] = valor instanceof FindOperator ? [...valor.value] : [valor];
      return tabela(entity).filter((row) => campo !== undefined && aceitos.includes(row[campo]));
    }),
    update: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    create: jest.fn((_entity: unknown, data: unknown) => data),
    save: jest.fn().mockResolvedValue(undefined),
  };
}

describe('NivelAcessoCascataService', () => {
  let linhas: Linhas;
  let manager: Record<string, jest.Mock>;
  let hasPermission: jest.Mock;
  let service: NivelAcessoCascataService;

  beforeEach(() => {
    linhas = {
      arquivos: [{ id: 'arquivo-1', nivelAcesso: NIVEL_ACESSO.PUBLICO }],
      dossies: [
        { id: 'dossie-1', arquivoId: 'arquivo-1', nivelAcesso: NIVEL_ACESSO.PUBLICO },
        { id: 'dossie-2', arquivoId: 'arquivo-1', nivelAcesso: NIVEL_ACESSO.SIGILOSO },
      ],
      documentos: [
        { id: 'doc-1', dossieId: 'dossie-1', nivelAcesso: NIVEL_ACESSO.PUBLICO, criadoPor: 'autor-1' },
        { id: 'doc-2', dossieId: 'dossie-1', nivelAcesso: NIVEL_ACESSO.SIGILOSO, criadoPor: 'autor-1' },
      ],
      liberacoesUsuario: [],
    };
    manager = fakeManager(linhas);
    hasPermission = jest.fn().mockResolvedValue(false);
    const dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager as unknown as EntityManager),
      ),
    } as unknown as DataSource;
    service = new NivelAcessoCascataService(dataSource, { hasPermission });
  });

  describe('assertPodeGerenciar', () => {
    it('should let ADMIN manage the nível de acesso', async () => {
      await expect(service.assertPodeGerenciar(admin)).resolves.toBeUndefined();
    });

    it('should forbid a user without DOCUMENTS_MANAGE_CONFIDENTIALITY', async () => {
      await expect(service.assertPodeGerenciar(viewer)).rejects.toThrow(ForbiddenException);
    });

    it('should let a user holding DOCUMENTS_MANAGE_CONFIDENTIALITY', async () => {
      hasPermission.mockResolvedValue(true);
      await expect(service.assertPodeGerenciar(viewer)).resolves.toBeUndefined();
      expect(hasPermission).toHaveBeenCalledWith('user-1', 'DOCUMENTS_MANAGE_CONFIDENTIALITY');
    });
  });

  describe('aplicarAoArquivo', () => {
    it('should raise only the contained items below the new level', async () => {
      const alteracoes = await service.aplicarAoArquivo('arquivo-1', NIVEL_ACESSO.RESTRITO, admin);

      expect(alteracoes).toEqual([
        {
          entidade: 'Dossie',
          entidadeId: 'dossie-1',
          nivelAnterior: NIVEL_ACESSO.PUBLICO,
          nivelNovo: NIVEL_ACESSO.RESTRITO,
        },
        {
          entidade: 'Document',
          entidadeId: 'doc-1',
          nivelAnterior: NIVEL_ACESSO.PUBLICO,
          nivelNovo: NIVEL_ACESSO.RESTRITO,
        },
      ]);
    });

    it('should throw NotFoundException when the Arquivo does not exist', async () => {
      await expect(
        service.aplicarAoArquivo('inexistente', NIVEL_ACESSO.RESTRITO, admin),
      ).rejects.toThrow(new NotFoundException('Arquivo não encontrado'));
      expect(manager['update']).not.toHaveBeenCalled();
    });

    it('should apply nothing without permission', async () => {
      await expect(
        service.aplicarAoArquivo('arquivo-1', NIVEL_ACESSO.RESTRITO, viewer),
      ).rejects.toThrow(ForbiddenException);
      expect(manager['update']).not.toHaveBeenCalled();
    });
  });

  describe('aplicarAoDossie', () => {
    it('should throw NotFoundException when the Dossiê does not exist', async () => {
      await expect(
        service.aplicarAoDossie('inexistente', NIVEL_ACESSO.SIGILOSO, admin),
      ).rejects.toThrow(new NotFoundException('Dossiê não encontrado'));
      expect(manager['update']).not.toHaveBeenCalled();
    });

    it('should drop department grants and grant the author when raising to Sigiloso', async () => {
      const alteracoes = await service.aplicarAoDossie('dossie-1', NIVEL_ACESSO.SIGILOSO, admin);

      expect(alteracoes.map((a) => a.entidadeId)).toEqual(['doc-1']);
      expect(manager['delete']).toHaveBeenCalledWith(DocumentAccessDepartment, expect.anything());
      expect(manager['save']).toHaveBeenCalledWith(DocumentAccessUser, [
        { documentId: 'doc-1', usuarioId: 'autor-1' },
      ]);
    });

    it('should not touch the documents when lowering the Dossiê', async () => {
      const alteracoes = await service.aplicarAoDossie('dossie-1', NIVEL_ACESSO.PUBLICO, admin);

      expect(alteracoes).toEqual([]);
      expect(manager['update']).toHaveBeenCalledTimes(1);
    });
  });
});
