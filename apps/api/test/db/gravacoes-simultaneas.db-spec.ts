import type { DataSource, EntityManager } from 'typeorm';
import {
  Document, DocumentAccessDepartment, DocumentAccessUser, Dossie, NIVEL_ACESSO, Perfil, UserDepartment,
} from '@ged/database';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import { ApplyDocumentConfidentialityUseCase } from '@/modules/documents/use-cases/apply-document-confidentiality.use-case';
import { DEPARTAMENTOS, idDaPessoa, type NomeDaPessoa } from '../fixtures/acesso-aos-documentos';
import { gravarPessoasDoGabarito, tokenDaPessoa } from './pessoas-do-gabarito';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Duas pessoas alterando o mesmo Documento no mesmo instante, contra Postgres real: cada uma na sua transação.
describe('Duas alterações do Nível de acesso ao mesmo tempo (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let documents: DocumentsService;
  let sequencia = 0;

  beforeAll(async () => {
    banco = await createEmptyDatabase('gravacoes_simultaneas');
    await banco.migrar();
    ({ dataSource } = banco);
    await gravarPessoasDoGabarito(dataSource.manager);
    const naoUsado = {} as never;
    documents = new DocumentsService(
      new DocumentsRepository(dataSource.getRepository(Document)),
      naoUsado,
      naoUsado,
      naoUsado,
      dataSource.getRepository(Dossie),
      dataSource.getRepository(DocumentAccessDepartment),
      dataSource.getRepository(DocumentAccessUser),
      dataSource,
      new ApplyDocumentConfidentialityUseCase(),
      { permite: () => Promise.resolve(true) } as never,
      new ContaAtualService(dataSource),
    );
  });
  afterAll(() => banco?.destroy());

  async function documento(nivelAcesso: Document['nivelAcesso'], ...liberadas: NomeDaPessoa[]): Promise<string> {
    sequencia += 1;
    const { id } = await dataSource.manager.save(Document, {
      nome: 'Documento',
      origem: 'NATO_DIGITAL',
      nivelAcesso,
      departamentoId: DEPARTAMENTOS.dono,
      dataDocumento: new Date(),
      faseDesde: new Date(),
      numeroProtocolo: `2097/${String(sequencia).padStart(6, '0')}`,
      arquivoNome: 'd.pdf',
      arquivoChave: `documentos/simultaneo-${sequencia}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 1,
    });
    for (const quem of liberadas) await liberar(dataSource.manager, id, quem);
    return id;
  }
  const liberar = (manager: EntityManager, documentId: string, quem: NomeDaPessoa) =>
    manager.insert(DocumentAccessUser, { documentId, usuarioId: idDaPessoa(quem) });
  const liberadas = async (documentId: string) =>
    (await dataSource.manager.findBy(DocumentAccessUser, { documentId })).map(({ usuarioId }) => usuarioId).sort();

  /** `acao` começa depois de `gravar`, que só termina quando ela já espera por ele. */
  async function durante<T>(gravar: (manager: EntityManager) => Promise<unknown>, acao: () => Promise<T>): Promise<T> {
    const queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    try {
      await gravar(queryRunner.manager);
      let terminou = false;
      const resultado = acao().finally(() => {
        terminou = true;
      });
      resultado.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(terminou).toBe(false);
      await queryRunner.commitTransaction();
      return await resultado;
    } finally {
      await queryRunner.release();
    }
  }

  it('should leave whoever saves last able to open the Sigiloso, never nobody', async () => {
    const [ana, bia] = ['liberada que é gestora no dono', 'gestor no dono'] as const;
    for (let vez = 0; vez < 10; vez += 1) {
      const id = await documento(NIVEL_ACESSO.SIGILOSO, ana, bia);
      const [x, y] = [idDaPessoa('sem perfil'), idDaPessoa('só vê no dono')];

      const resultados = await Promise.allSettled([
        documents.update(id, { accessUserIds: [x] }, tokenDaPessoa(ana)),
        documents.update(id, { accessUserIds: [y] }, tokenDaPessoa(bia)),
      ]);

      // Uma gravação inteira ou a outra, nunca a mistura das duas.
      const finais = [[idDaPessoa(ana), x].sort(), [idDaPessoa(bia), y].sort()];
      expect(finais).toContainEqual(await liberadas(id));
      expect(resultados.some(({ status }) => status === 'fulfilled')).toBe(true);
    }
  });

  it.each([
    ['whose level changed', { nivelAcesso: NIVEL_ACESSO.RESTRITO }],
    ['that went to another departamento', { departamentoId: DEPARTAMENTOS.outro }],
  ])('should refuse, changing nothing, a Documento %s after it was read', async (_caso, mudanca) => {
    const quem = 'gestor com sigilosos no dono';
    const id = await documento(NIVEL_ACESSO.SIGILOSO, 'sem perfil');

    await expect(
      durante(
        (manager) => manager.update(Document, id, mudanca),
        () => documents.update(id, { nivelAcesso: NIVEL_ACESSO.SIGILOSO, accessUserIds: [] }, tokenDaPessoa(quem)),
      ),
    ).rejects.toMatchObject({ status: 409 });

    expect(await dataSource.manager.findOneByOrFail(Document, { id })).toMatchObject(mudanca);
    expect(await liberadas(id)).toEqual([idDaPessoa('sem perfil')]);
  });

  it('should not leave a Sigiloso with nobody released when it goes to a departamento where who moves it does not open it', async () => {
    const quem = 'gestor com sigilosos no dono';
    const perfil = await dataSource.manager.save(Perfil, {
      nome: 'Só protocola', escopo: 'DEPARTAMENTO', permissoes: ['VISUALIZAR', 'PROTOCOLAR'],
    });
    await dataSource.manager.insert(UserDepartment, {
      usuarioId: idDaPessoa(quem), departamentoId: DEPARTAMENTOS.outro, perfilId: perfil.id,
    });
    const semNinguem = await documento(NIVEL_ACESSO.SIGILOSO);
    const comAlguem = await documento(NIVEL_ACESSO.SIGILOSO, 'sem perfil');

    for (const id of [semNinguem, comAlguem]) {
      await documents.update(id, { departamentoId: DEPARTAMENTOS.outro }, tokenDaPessoa(quem));
    }

    expect(await liberadas(semNinguem)).toEqual([idDaPessoa(quem)]);
    expect(await liberadas(comAlguem)).toEqual([idDaPessoa('sem perfil')]);
  });

  it('should not release who opens it by the perfil', async () => {
    const quem = 'gestor com sigilosos no dono';
    const id = await documento(NIVEL_ACESSO.RESTRITO);

    await documents.update(
      id,
      { nivelAcesso: NIVEL_ACESSO.SIGILOSO, fundamento: 'SEGREDO_COMERCIAL', accessUserIds: [idDaPessoa('sem perfil')] },
      tokenDaPessoa(quem),
    );

    expect(await liberadas(id)).toEqual([idDaPessoa('sem perfil')]);
  });
});
