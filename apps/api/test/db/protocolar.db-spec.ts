import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { In, type DataSource } from 'typeorm';
import { Department, Document, Dossie, ORIGEM_DOCUMENTO, TipoDocumental, User } from '@ged/database';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import type { ClassesService } from '@/modules/classes/classes.service';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { ProtocoloRepository } from '@/modules/documents/protocolo/protocolo.repository';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { UploadDocumentUseCase } from '@/modules/documents/use-cases/upload-document.use-case';
import type { ModoUsoService } from '@/modules/modo-uso/modo-uso.service';
import type { TiposDocumentaisService } from '@/modules/tipos-documentais/tipos-documentais.service';
import { pdf } from '../fixtures/conteudos';
import { createTestDataSource } from './test-database';

// Contra Postgres real: é a trava da sequência do ano que separa dois envios simultâneos, e um
// fake em memória não a tem. Grava de verdade (cada envio abre a própria transação) e limpa no fim.
describe('Protocolar o mesmo envio duas vezes ao mesmo tempo (Postgres)', () => {
  let dataSource: DataSource;
  let usuario: User;
  let outra: User;
  let tipo: TipoDocumental;
  let departamento: Department;
  let useCase: UploadDocumentUseCase;
  const apagados: string[] = [];

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    const { manager } = dataSource;
    const novoUsuario = () =>
      manager.save(User, {
        name: 'Protocolo',
        email: `protocolo-${randomUUID()}@teste.local`,
        passwordHash: 'x',
      });
    usuario = await novoUsuario();
    outra = await novoUsuario();
    tipo = await manager.save(TipoDocumental, { nome: `Tipo ${randomUUID()}` });
    departamento = await manager.save(Department, {
      nome: `Departamento ${randomUUID()}`,
      sigla: `P${randomUUID().slice(0, 6)}`,
    });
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
      new ApplyDocumentConfidentialityUseCase(),
      {} as ClassesService,
      new ProtocoloRepository(),
      { permite: async () => true } as unknown as ModoUsoService,
      { assertSelecionavel: async () => undefined } as unknown as TiposDocumentaisService,
      new ContaAtualService(dataSource),
    );
  });

  afterAll(async () => {
    if (!dataSource) return;
    const pessoas = [usuario, outra].flatMap((pessoa) => (pessoa ? [pessoa.id] : []));
    if (pessoas.length > 0) await dataSource.manager.delete(Document, { criadoPor: In(pessoas) });
    if (tipo) await dataSource.manager.delete(TipoDocumental, tipo.id);
    if (departamento) await dataSource.manager.delete(Department, departamento.id);
    if (pessoas.length > 0) await dataSource.manager.delete(User, pessoas);
    await dataSource.destroy();
  });

  const enviar = (envioId: string, conteudo = 'conteúdo', quem: User = usuario) =>
    useCase.execute(
      {
        envioId,
        nome: 'Clique duplo',
        origem: ORIGEM_DOCUMENTO.NATO_DIGITAL,
        fundamento: 'DADOS_PESSOAIS',
        tipoDocumentalId: tipo.id,
        departamentoId: departamento.id,
        actingUser: { sub: quem.id, email: quem.email, superAdmin: false },
      },
      {
        buffer: pdf(conteudo),
        originalname: 'clique.pdf',
        mimetype: 'application/pdf',
      } as Express.Multer.File,
    );
  const gravado = (id: string) => dataSource.manager.findOneByOrFail(Document, { id });

  it('should create one Documento and keep the numbering without gaps', async () => {
    const envioId = randomUUID();

    const respostas = await Promise.all([enviar(envioId), enviar(envioId), enviar(envioId)]);

    expect(new Set(respostas.map((r) => r.document.id)).size).toBe(1);
    expect(new Set(respostas.map((r) => r.document.numeroProtocolo)).size).toBe(1);
    expect(respostas.map((r) => r.jaRegistrado).sort()).toEqual([false, true, true]);
    expect(await dataSource.manager.countBy(Document, { criadoPor: usuario.id })).toBe(1);
    // O Conteúdo dos envios que não valeram não fica no Storage; o do que valeu, sim.
    expect(apagados).toHaveLength(2);
    expect(apagados).not.toContain((await gravado(respostas[0].document.id)).arquivoChave);

    const sequencia = (numero: string) => Number(numero.split('/')[1]);
    const { document } = await enviar(randomUUID());
    expect(sequencia(document.numeroProtocolo)).toBe(
      sequencia(respostas[0].document.numeroProtocolo) + 1,
    );
  });

  it('should refuse one of two simultaneous Conteúdos and leave the other whole', async () => {
    const envioId = randomUUID();
    const respostas = await Promise.allSettled([enviar(envioId, 'um'), enviar(envioId, 'dois')]);

    const [aceita, ...outras] = respostas.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const recusas = respostas.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
    expect(outras).toEqual([]);
    expect(recusas).toEqual([expect.any(ConflictException)]);
    const row = await gravado(aceita.document.id);
    expect(row.hashSha256).toBe(aceita.document.hashSha256);
    expect(apagados).not.toContain(row.arquivoChave);
  });

  it('should never reach the Documento of another person, by its id or by the same envio', async () => {
    const envioId = randomUUID();
    const { document } = await enviar(envioId, 'da primeira');
    const antes = await gravado(document.id);

    const respostas = await Promise.all([
      enviar(document.id, 'da segunda', outra),
      enviar(envioId, 'da segunda', outra),
    ]);

    for (const resposta of respostas) {
      expect(resposta.jaRegistrado).toBe(false);
      expect(resposta.document.id).not.toBe(document.id);
    }
    expect(await gravado(document.id)).toEqual(antes);
  });
});
