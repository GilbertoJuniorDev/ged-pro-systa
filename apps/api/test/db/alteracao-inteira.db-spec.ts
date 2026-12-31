import type { DataSource } from 'typeorm';
import { Arquivo, ArquivoDepartment, Classe, Document, Dossie, NIVEL_ACESSO, User } from '@ged/database';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ArquivosService } from '@/modules/arquivos/arquivos.service';
import { AtualizarArquivoUseCase } from '@/modules/arquivos/use-cases/atualizar-arquivo.use-case';
import { CreateArquivoUseCase } from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import { AtualizarDossieUseCase } from '@/modules/dossies/use-cases/atualizar-dossie.use-case';
import { NivelAcessoCascataService } from '@/modules/nivel-acesso/nivel-acesso-cascata.service';
import { DEPARTAMENTOS } from '../fixtures/acesso-aos-documentos';
import { gravarPessoasDoGabarito, tokenDaPessoa } from './pessoas-do-gabarito';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

// Um pedido que muda várias partes de um Arquivo ou Dossiê vale inteiro ou não vale, contra Postgres real.
describe('Alterar um Arquivo ou Dossiê é um ato só (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let arquivos: ArquivosService;
  let dossies: DossiesService;
  let falha: Error | null = null;
  let classes: Classe[];
  let sequencia = 0;
  const user = tokenDaPessoa('gestor com sigilosos no dono');
  const naoUsado = {} as never;

  /** A cascata é a última escrita. Com `falha`, ela grava e só então falha. */
  class CascataQuePodeFalhar extends NivelAcessoCascataService {
    override async aplicarAoArquivo(...pedido: Parameters<NivelAcessoCascataService['aplicarAoArquivo']>) {
      const alteracoes = await super.aplicarAoArquivo(...pedido);
      if (falha) throw falha;
      return alteracoes;
    }
    override async aplicarAoDossie(...pedido: Parameters<NivelAcessoCascataService['aplicarAoDossie']>) {
      const alteracoes = await super.aplicarAoDossie(...pedido);
      if (falha) throw falha;
      return alteracoes;
    }
  }

  beforeAll(async () => {
    banco = await createEmptyDatabase('alteracao_inteira');
    await banco.migrar();
    ({ dataSource } = banco);
    await gravarPessoasDoGabarito(dataSource.manager);
    classes = await dataSource.manager.save(Classe, [{ codigo: '801', nome: 'Antiga' }, { codigo: '802', nome: 'Nova' }]);
    const repo = <T extends object>(entidade: new () => T) => dataSource.getRepository(entidade);
    const conta = new ContaAtualService(dataSource);
    const cascata = new CascataQuePodeFalhar(dataSource);
    const arquivosNoBanco = new ArquivosRepository(
      repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User),
    );
    const dossiesNoBanco = new DossiesRepository(repo(Dossie), repo(Document));
    const resolverClassificacao = (classeId: string) => Promise.resolve({ classeId, temporalidadeId: null });
    arquivos = new ArquivosService(
      arquivosNoBanco, naoUsado, naoUsado, new AtualizarArquivoUseCase(dataSource, arquivosNoBanco, cascata), naoUsado,
      naoUsado, conta,
    );
    dossies = new DossiesService(
      dossiesNoBanco, naoUsado, arquivosNoBanco, { resolverClassificacao } as never,
      new AtualizarDossieUseCase(dataSource, dossiesNoBanco, cascata), naoUsado, conta,
    );
  });
  afterAll(() => banco?.destroy());
  beforeEach(() => {
    falha = null;
  });

  async function guardados() {
    sequencia += 1;
    const arquivo = await new CreateArquivoUseCase(dataSource).execute({
      nome: 'Caixa', enderecamentoId: null, suporte: 'FISICO', responsavelId: null, dataAbertura: '2026-01-01',
      departamentoId: DEPARTAMENTOS.dono, departamentosAdicionais: [{ departamentoId: DEPARTAMENTOS.adicional, tipo: 'LEITURA' }],
    });
    const dossie = await dataSource.manager.save(Dossie, {
      nome: 'Pasta', departamentoId: DEPARTAMENTOS.dono, arquivoId: arquivo.id, classeId: classes[0].id, dataAbertura: new Date(),
    });
    const documento = await dataSource.manager.save(Document, {
      nome: 'Documento', origem: 'NATO_DIGITAL', departamentoId: DEPARTAMENTOS.dono, dossieId: dossie.id,
      dataDocumento: new Date(), faseDesde: new Date(), numeroProtocolo: `2095/${String(sequencia).padStart(6, '0')}`,
      arquivoNome: 'd.pdf', arquivoChave: `documentos/inteira-${sequencia}.pdf`, arquivoMimeType: 'application/pdf', arquivoTamanho: 1,
    });
    return { arquivo, dossie, documento };
  }

  /** Todas as linhas do que o pedido toca. */
  const retrato = async () =>
    Promise.all(
      ['arquivos', 'arquivo_departments', 'dossies', 'documents', 'document_access_users'].map(async (tabela) =>
        (await dataSource.query<{ linha: string }[]>(`SELECT row_to_json(t)::text AS linha FROM "${tabela}" t`))
          .map(({ linha }) => linha)
          .sort(),
      ),
    );

  it('should change nothing in an Arquivo when the last write fails, and everything when it does not', async () => {
    const { arquivo, dossie, documento } = await guardados();
    const pedido = {
      nome: 'Outra caixa',
      departamentosAdicionais: [{ departamentoId: DEPARTAMENTOS.outro, tipo: 'EDICAO' }],
      nivelAcesso: NIVEL_ACESSO.SIGILOSO,
    } as const;
    const antes = await retrato();

    falha = new Error('banco fora');
    await expect(arquivos.update(arquivo.id, pedido, user)).rejects.toThrow('banco fora');
    expect(await retrato()).toEqual(antes);

    falha = null;
    const { arquivo: alterado, alteracoesEmCascata } = await arquivos.update(arquivo.id, pedido, user);
    expect(alterado).toMatchObject({ nome: 'Outra caixa', nivelAcesso: 'SIGILOSO' });
    expect(alteracoesEmCascata.map(({ entidadeId }) => entidadeId)).toEqual([dossie.id, documento.id]);
    expect(await dataSource.manager.findBy(ArquivoDepartment, { arquivoId: arquivo.id })).toMatchObject([
      { departamentoId: DEPARTAMENTOS.outro, tipo: 'EDICAO' },
    ]);
  });

  it('should change nothing in a Dossiê when the last write fails, and everything when it does not', async () => {
    const { dossie, documento } = await guardados();
    const pedido = { nome: 'Outra pasta', classeId: classes[1].id, nivelAcesso: NIVEL_ACESSO.SIGILOSO };
    const antes = await retrato();

    falha = new Error('banco fora');
    await expect(dossies.update(dossie.id, pedido, user)).rejects.toThrow('banco fora');
    expect(await retrato()).toEqual(antes);

    falha = null;
    const { dossie: alterado, alteracoesEmCascata } = await dossies.update(dossie.id, pedido, user);
    expect(alterado).toMatchObject(pedido);
    expect(alteracoesEmCascata.map(({ entidadeId }) => entidadeId)).toEqual([documento.id]);
  });

  describe('muitas alterações ao mesmo tempo', () => {
    const NIVEIS = [NIVEL_ACESSO.RESTRITO, NIVEL_ACESSO.SIGILOSO] as const;
    const TIPOS = ['LEITURA', 'EDICAO'] as const;

    /** O que cada pedido respondeu de errado, e uma vez só. */
    const recusas = async (pedidos: readonly Promise<unknown>[]) =>
      [...new Set((await Promise.allSettled(pedidos)).flatMap((r) => (r.status === 'rejected' ? [String(r.reason)] : [])))];

    it('should make each edit of the same Arquivo wait for the other, and never refuse one for it', async () => {
      const { arquivo } = await guardados();
      for (let vez = 0; vez < 8; vez += 1) {
        await expect(
          recusas(
            Array.from({ length: 10 }, (_, i) =>
              arquivos.update(
                arquivo.id,
                {
                  nome: `Caixa ${vez}-${i}`,
                  departamentosAdicionais: [{ departamentoId: i % 2 ? DEPARTAMENTOS.outro : DEPARTAMENTOS.adicional, tipo: TIPOS[(vez + i) % 2] }],
                  nivelAcesso: NIVEIS[(vez + 1) % 2],
                },
                user,
              ),
            ),
          ),
        ).resolves.toEqual([]);
      }
    });

    it('should let an Arquivo and the Dossiê inside it be edited at once', async () => {
      for (let vez = 0; vez < 15; vez += 1) {
        const { arquivo, dossie } = await guardados();
        await expect(
          recusas([
            arquivos.update(arquivo.id, { nome: 'A', nivelAcesso: NIVEL_ACESSO.SIGILOSO }, user),
            ...[1, 2, 3].map((n) =>
              dossies.update(dossie.id, { nome: `P${n}`, classeId: classes[1].id, nivelAcesso: NIVEL_ACESSO.SIGILOSO }, user),
            ),
            arquivos.update(arquivo.id, { nome: 'B', nivelAcesso: NIVEL_ACESSO.SIGILOSO }, user),
          ]),
        ).resolves.toEqual([]);
      }
    });
  });
});
