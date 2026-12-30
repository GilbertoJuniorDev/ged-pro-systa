import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DOCUMENT_FASE } from '@ged/database';
import type { Document, Dossie } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import type { DossiesService } from '../dossies/dossies.service';
import type { DocumentsService } from '../documents/documents.service';
import type { ClassesService } from '../classes/classes.service';
import type { ContaAtualService } from '../acesso/conta-atual.service';
import { acessoDoToken } from '../../../test/fakes/acesso.fakes';
import { ClassificarDocumentosService } from './classificar-documentos.service';
import type { ClassificarEmLoteUseCase } from './use-cases/classificar-em-lote.use-case';

const admin: JwtPayload = { sub: 'user-1', email: 'u@ged.local', superAdmin: false };
const viewer: JwtPayload = { ...admin, sub: 'viewer-1' };

const makeDossie = (overrides: Partial<Dossie> = {}): Dossie =>
  ({ id: 'dossie-1', nome: 'Processo', departamentoId: 'dept-1', classeId: null, ...overrides }) as Dossie;

const makeDocument = (overrides: Partial<Document> = {}): Document =>
  ({
    id: 'doc-1',
    nome: 'Contrato',
    departamentoId: 'dept-1',
    classeId: null,
    dossieId: null,
    fase: DOCUMENT_FASE.CORRENTE,
    ...overrides,
  }) as Document;

describe('ClassificarDocumentosService', () => {
  let dossiesService: jest.Mocked<Pick<DossiesService, 'findAll' | 'findOne' | 'assertPodeReceberClasse' | 'impedimentosDeClassificacao'>>;
  let documentsService: jest.Mocked<
    Pick<DocumentsService, 'findAll' | 'findOnePara' | 'assertPodeReceberDocumentos' | 'alcanceDe' | 'getAccessGrants'>
  >;
  let classesService: jest.Mocked<Pick<ClassesService, 'resolverClassificacao'>>;
  let classificarEmLote: { execute: jest.Mock };
  let service: ClassificarDocumentosService;

  beforeEach(() => {
    const vazia = { data: [], total: 0, page: 1, limit: 20 };
    dossiesService = {
      findAll: jest.fn().mockResolvedValue(vazia),
      impedimentosDeClassificacao: jest.fn().mockResolvedValue(new Map()),
      findOne: jest.fn(async (id: string, _user: JwtPayload) => makeDossie({ id })),
      assertPodeReceberClasse: jest.fn().mockResolvedValue(undefined),
    };
    documentsService = {
      findAll: jest.fn().mockResolvedValue(vazia),
      alcanceDe: jest.fn().mockResolvedValue(() => ({ ve: true, acoes: [] })),
      findOnePara: jest.fn(async (_acoes, id: string, _user: JwtPayload) => makeDocument({ id })),
      assertPodeReceberDocumentos: jest.fn().mockResolvedValue(undefined),
      getAccessGrants: jest.fn().mockResolvedValue({ departamentosAdicionais: [], acessoUsuarioIds: [] }),
    };
    classesService = {
      resolverClassificacao: jest.fn(async (classeId: string, departamentoId: string) => ({
        classeId,
        temporalidadeId: `t-${departamentoId}`,
      })),
    };
    classificarEmLote = {
      execute: jest.fn(async (plano: { dossies: { id: string }[]; documentos: { id: string }[] }) => ({
        dossies: plano.dossies.map(({ id }) => makeDossie({ id, classeId: 'classe-1' })),
        documentos: plano.documentos.map(({ id }) => makeDocument({ id, classeId: 'classe-1' })),
        sairamDaFila: new Set(),
      })),
    };
    service = new ClassificarDocumentosService(
      dossiesService as unknown as DossiesService,
      documentsService as unknown as DocumentsService,
      classesService as unknown as ClassesService,
      classificarEmLote as unknown as ClassificarEmLoteUseCase,
      { acesso: (quem: JwtPayload) => Promise.resolve(acessoDoToken(quem, quem === viewer ? [] : 'TODOS')) } as unknown as ContaAtualService,
    );
  });

  describe('fila', () => {
    it('should list only Dossiês without Classe', async () => {
      await service.listarDossies({ departamentoId: 'dept-1', search: 'x' }, admin);
      expect(dossiesService.findAll).toHaveBeenCalledWith({ departamentoId: 'dept-1', search: 'x', semClasse: true }, admin);
    });

    it('should list only Documentos avulsos without Classe', async () => {
      await service.listarDocumentos({ departamentoId: 'dept-1', page: 2 }, admin);
      expect(documentsService.findAll).toHaveBeenCalledWith(
        { departamentoId: 'dept-1', page: 2, semDossie: true, semClasse: true },
        admin,
      );
    });
  });

  describe('classificar', () => {
    it('should require at least one item', async () => {
      await expect(service.classificar({ classeId: 'classe-1' }, admin)).rejects.toThrow(
        BadRequestException,
      );
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });

    it('should write the whole lote at once with the vigente Temporalidade of each departamento', async () => {
      documentsService.findOnePara.mockResolvedValue(
        makeDocument({ id: 'doc-1', departamentoId: 'dept-2' }),
      );

      const resultado = await service.classificar(
        { classeId: 'classe-1', dossieIds: ['dossie-1', 'dossie-1'], documentIds: ['doc-1'] },
        admin,
      );

      expect(classificarEmLote.execute).toHaveBeenCalledTimes(1);
      expect(classificarEmLote.execute).toHaveBeenCalledWith({
        dossies: [{ id: 'dossie-1', departamentoId: 'dept-1', classeId: 'classe-1', temporalidadeId: 't-dept-1' }],
        documentos: [
          { id: 'doc-1', departamentoId: 'dept-2', classeId: 'classe-1', temporalidadeId: 't-dept-2', recebeDepartamentoId: undefined },
        ],
      });
      expect(resultado.dossies).toEqual([
        { antes: makeDossie(), depois: makeDossie({ classeId: 'classe-1' }) },
      ]);
      expect(resultado.documentos).toHaveLength(1);
    });

    it('should refuse the lote when a Dossiê is already classified', async () => {
      dossiesService.findOne.mockResolvedValue(makeDossie({ classeId: 'classe-9' }));

      await expect(
        service.classificar({ classeId: 'classe-1', dossieIds: ['dossie-1'] }, admin),
      ).rejects.toThrow(ConflictException);
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });

    it('should refuse the lote when a Dossiê cannot receive a Classe', async () => {
      dossiesService.assertPodeReceberClasse.mockRejectedValue(
        new ConflictException('Dossiê encerrado: reabra o Dossiê para mudar Classe ou Arquivo'),
      );

      await expect(
        service.classificar({ classeId: 'classe-1', dossieIds: ['dossie-1'] }, admin),
      ).rejects.toThrow(ConflictException);
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });

    it.each([
      ['inside a Dossiê', { dossieId: 'dossie-1' }],
      ['already classified', { classeId: 'classe-9' }],
      ['out of the Fase Corrente', { fase: DOCUMENT_FASE.INTERMEDIARIA }],
    ])('should refuse a Documento %s', async (_caso, overrides) => {
      documentsService.findOnePara.mockResolvedValue(makeDocument(overrides));

      await expect(
        service.classificar({ classeId: 'classe-1', documentIds: ['doc-1'] }, admin),
      ).rejects.toThrow(ConflictException);
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });

    it('should classify nothing when the Classe is not available for one departamento', async () => {
      classesService.resolverClassificacao.mockRejectedValue(
        new BadRequestException('Classe indisponível para o departamento'),
      );

      await expect(
        service.classificar({ classeId: 'classe-1', dossieIds: ['dossie-1'] }, admin),
      ).rejects.toThrow(BadRequestException);
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });

    it('should adopt the informed departamento for a Documento without one', async () => {
      documentsService.findOnePara.mockResolvedValue(makeDocument({ departamentoId: null }));

      await service.classificar(
        { classeId: 'classe-1', documentIds: ['doc-1'], departamentoId: 'dept-1' },
        viewer,
      );

      expect(classificarEmLote.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          documentos: [
            { id: 'doc-1', departamentoId: null, classeId: 'classe-1', temporalidadeId: 't-dept-1', recebeDepartamentoId: 'dept-1' },
          ],
        }),
      );
    });

    it('should require the departamento for a Documento without one', async () => {
      documentsService.findOnePara.mockResolvedValue(makeDocument({ departamentoId: null }));

      await expect(
        service.classificar({ classeId: 'classe-1', documentIds: ['doc-1'], dossieIds: ['dossie-1'] }, admin),
      ).rejects.toThrow(BadRequestException);
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });

    it('should forbid adopting a departamento where the user may not protocolar', async () => {
      documentsService.findOnePara.mockResolvedValue(makeDocument({ departamentoId: null }));
      documentsService.assertPodeReceberDocumentos.mockRejectedValue(new ForbiddenException());

      await expect(
        service.classificar(
          { classeId: 'classe-1', documentIds: ['doc-1'], departamentoId: 'dept-9' },
          viewer,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(classificarEmLote.execute).not.toHaveBeenCalled();
    });
  });
});
