import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { Department, Document, Dossie, ORIGEM_DOCUMENTO, ROLE, TipoDocumental, User } from '@ged/database';
import type { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { ProtocoloRepository } from '@/modules/documents/protocolo/protocolo.repository';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import type { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import type { TiposDocumentaisService } from '@/modules/tipos-documentais/tipos-documentais.service';
import type { UserPermissionsService } from '@/modules/user-permissions/user-permissions.service';
import { createTestDataSource } from './test-database';

// Contra Postgres real: é a trava da sequência do ano que separa dois envios simultâneos, e um
// fake em memória não a tem. Grava de verdade (cada envio abre a própria transação) e limpa no fim.
describe('Protocolar o mesmo envio duas vezes ao mesmo tempo (Postgres)', () => {
  let dataSource: DataSource;
  let usuario: User;
  let tipo: TipoDocumental;
  let useCase: UploadDocumentUseCase;
  const apagados: string[] = [];
  const envios: string[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    const { manager } = dataSource;
    usuario = await manager.save(User, {
      name: 'Protocolo',
      email: `protocolo-${randomUUID()}@teste.local`,
      passwordHash: 'x',
    });
    tipo = await manager.save(TipoDocumental, { nome: `Tipo ${randomUUID()}` });
    let gravados = 0;
    useCase = new UploadDocumentUseCase(
      new DocumentsRepository(manager.getRepository(Document)),
      {
        save: async ({ buffer }) => ({ chave: `teste/${(gravados += 1)}`, tamanho: buffer.length }),
        getStream: () => Promise.reject(new Error('não usado')),
        delete: async (chave) => void apagados.push(chave),
      },
      manager.getRepository(Department),
      manager.getRepository(Dossie),
      dataSource,
      new ApplyDocumentConfidentialityUseCase({} as UserPermissionsService),
      {} as ClassesService,
      new ProtocoloRepository(),
      { permite: async () => true } as unknown as ModoUsoService,
      { assertSelecionavel: async () => undefined } as unknown as TiposDocumentaisService,
    );
  });

  afterAll(async () => {
    if (!dataSource) return;
    if (envios.length > 0) await dataSource.manager.delete(Document, envios);
    if (tipo) await dataSource.manager.delete(TipoDocumental, tipo.id);
    if (usuario) await dataSource.manager.delete(User, usuario.id);
    await dataSource.destroy();
  });

  it('should create one Documento, with the id of the envio, and keep the numbering without gaps', async () => {
    const enviar = (envioId: string) =>
      useCase.execute(
        {
          envioId,
          nome: 'Clique duplo',
          origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
          tipoDocumentalId: tipo.id,
          actingUser: { sub: usuario.id, email: usuario.email, role: ROLE.ADMIN },
        },
        {
          buffer: Buffer.from('conteúdo'),
          originalname: 'clique.pdf',
          mimetype: 'application/pdf',
        } as Express.Multer.File,
      );
    const envioId = randomUUID();
    const seguinte = randomUUID();
    envios.push(envioId, seguinte);

    const respostas = await Promise.all([enviar(envioId), enviar(envioId), enviar(envioId)]);

    expect(respostas.map((r) => r.document.id)).toEqual([envioId, envioId, envioId]);
    expect(new Set(respostas.map((r) => r.document.numeroProtocolo)).size).toBe(1);
    expect(respostas.map((r) => r.jaRegistrado).sort()).toEqual([false, true, true]);
    expect(await dataSource.manager.countBy(Document, { criadoPor: usuario.id })).toBe(1);
    expect(apagados).toHaveLength(2); // o Conteúdo dos envios que não valeram não fica no Storage

    const sequencia = (numero: string) => Number(numero.split('/')[1]);
    const { document } = await enviar(seguinte);
    expect(sequencia(document.numeroProtocolo)).toBe(
      sequencia(respostas[0].document.numeroProtocolo) + 1,
    );
  });
});
