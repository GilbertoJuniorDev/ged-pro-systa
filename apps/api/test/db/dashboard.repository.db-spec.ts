import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import {
  Arquivo,
  ARQUIVO_STATUS,
  Classe,
  Department,
  DESTINACAO_FINAL,
  Document,
  DOCUMENT_FASE,
  Dossie,
  EVENTO_INICIO,
  NIVEL_ACESSO,
  Temporalidade,
  UNIDADE_PRAZO,
} from '@ged/database';
import type { DocumentFase, EventoInicio, NivelAcesso, UnidadePrazo } from '@ged/database';
import { DashboardRepository } from '@/modules/dashboard/dashboard.repository';
import type { DashboardFiltro } from '@/modules/dashboard/interfaces/dashboard-repository.interface';
import { acessoDoToken } from '../fakes/acesso.fakes';
import { createTestDataSource } from './test-database';

// Contra Postgres real: o SQL cru do DashboardRepository (CASE/COALESCE/make_interval e o
// fragmento de escopo) só é validado executando. Cada teste roda numa transação revertida.

// O departamento do Dashboard, para quem acessa todos e para quem tem perfil só num deles.
const deTodos = (departamentoId: string): DashboardFiltro => ({
  acesso: acessoDoToken({ sub: crypto.randomUUID(), email: 'admin@teste.local', superAdmin: false }),
  departamentoId,
});
const comPerfilEm = (perfilEm: string, departamentoId: string): DashboardFiltro => ({
  acesso: acessoDoToken({ sub: crypto.randomUUID(), email: 'x@teste.local', superAdmin: false }, [perfilEm]),
  departamentoId,
});

function anosAtras(anos: number): Date {
  const data = new Date();
  data.setFullYear(data.getFullYear() - anos);
  return data;
}

function mesesAtras(meses: number): Date {
  const data = new Date();
  data.setMonth(data.getMonth() - meses);
  return data;
}

function isoDate(data: Date): string {
  return data.toISOString().slice(0, 10);
}

let sequencial = 0;
function proximo(): number {
  sequencial += 1;
  return sequencial;
}

class Seed {
  constructor(private readonly manager: EntityManager) {}

  department(): Promise<Department> {
    const n = proximo();
    return this.manager.save(Department, { nome: `Departamento ${n}`, sigla: `D${n}` });
  }

  async temporalidade(input: {
    readonly eventoInicio: EventoInicio;
    readonly prazoCorrente: number;
    readonly prazoIntermediario: number;
    readonly unidade: UnidadePrazo;
  }): Promise<Temporalidade> {
    const n = proximo();
    const classe = await this.manager.save(Classe, { codigo: `C${n}`, nome: `Classe ${n}` });
    return this.manager.save(Temporalidade, {
      classeId: classe.id,
      versao: 1,
      prazoCorrente: input.prazoCorrente,
      prazoIntermediario: input.prazoIntermediario,
      unidade: input.unidade,
      eventoInicio: input.eventoInicio,
      destinacao: DESTINACAO_FINAL.ELIMINACAO,
      vigenteDesde: isoDate(anosAtras(10)),
    });
  }

  arquivo(departamentoId: string, dataEncerramento: Date | null): Promise<Arquivo> {
    const n = proximo();
    return this.manager.save(Arquivo, {
      codigo: `A${n}`,
      ano: 2020,
      sequencia: n,
      nome: `Arquivo ${n}`,
      status: dataEncerramento ? ARQUIVO_STATUS.ENCERRADO : ARQUIVO_STATUS.ABERTO,
      dataEncerramento,
      dataAbertura: isoDate(anosAtras(10)),
      departamentoId,
    });
  }

  dossie(input: {
    readonly departamentoId: string;
    readonly arquivoId: string | null;
    readonly dataEncerramento: Date | null;
  }): Promise<Dossie> {
    const n = proximo();
    return this.manager.save(Dossie, {
      nome: `Dossiê ${n}`,
      departamentoId: input.departamentoId,
      arquivoId: input.arquivoId,
      dataEncerramento: input.dataEncerramento,
    });
  }

  document(input: {
    readonly departamentoId: string;
    readonly temporalidadeId?: string | null;
    readonly dossieId?: string | null;
    readonly fase?: DocumentFase;
    readonly faseDesde?: Date;
    readonly dataDocumento?: Date;
    readonly nivelAcesso?: NivelAcesso;
    readonly excluidoEm?: Date | null;
  }): Promise<Document> {
    const n = proximo();
    return this.manager.save(Document, {
      nome: `Documento ${n}`,
      departamentoId: input.departamentoId,
      temporalidadeId: input.temporalidadeId ?? null,
      dossieId: input.dossieId ?? null,
      fase: input.fase ?? DOCUMENT_FASE.CORRENTE,
      faseDesde: input.faseDesde ?? new Date(),
      dataDocumento: input.dataDocumento ?? new Date(),
      nivelAcesso: input.nivelAcesso ?? NIVEL_ACESSO.RESTRITO,
      excluidoEm: input.excluidoEm ?? null,
      motivoExclusao: input.excluidoEm ? 'Excluído no teste' : null,
      numeroProtocolo: `2099/${String(n).padStart(6, '0')}`,
      arquivoNome: 'conteudo.pdf',
      arquivoChave: `documentos/${n}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 100,
    });
  }
}

describe('DashboardRepository (Postgres)', () => {
  let dataSource: DataSource;
  let queryRunner: QueryRunner;
  let repository: DashboardRepository;
  let seed: Seed;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  beforeEach(async () => {
    queryRunner = dataSource.createQueryRunner();
    await queryRunner.startTransaction();
    const { manager } = queryRunner;
    repository = new DashboardRepository(
      manager.getRepository(Document),
      manager.getRepository(Arquivo),
      manager.getRepository(Dossie),
    );
    seed = new Seed(manager);
  });

  afterEach(async () => {
    await queryRunner.rollbackTransaction();
    await queryRunner.release();
  });

  describe('countAptosTransferencia', () => {
    it('should count by the encerramento do Dossiê or, with it open, of its Arquivo, and by data_documento', async () => {
      const departamento = await seed.department();
      const porEncerramento = await seed.temporalidade({
        eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE,
        prazoCorrente: 2,
        prazoIntermediario: 3,
        unidade: UNIDADE_PRAZO.ANOS,
      });
      const porDataDocumento = await seed.temporalidade({
        eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
        prazoCorrente: 6,
        prazoIntermediario: 6,
        unidade: UNIDADE_PRAZO.MESES,
      });
      const arquivoEncerrado = await seed.arquivo(departamento.id, anosAtras(3));
      const arquivoAberto = await seed.arquivo(departamento.id, null);
      const dossieAbertoEmArquivoEncerrado = await seed.dossie({
        departamentoId: departamento.id,
        arquivoId: arquivoEncerrado.id,
        dataEncerramento: null,
      });
      const dossieEncerradoRecente = await seed.dossie({
        departamentoId: departamento.id,
        arquivoId: arquivoEncerrado.id,
        dataEncerramento: anosAtras(1),
      });
      const dossieAbertoEmArquivoAberto = await seed.dossie({
        departamentoId: departamento.id,
        arquivoId: arquivoAberto.id,
        dataEncerramento: null,
      });
      const base = { departamentoId: departamento.id, temporalidadeId: porEncerramento.id };

      // Aptos: Dossiê aberto conta pelo encerramento do Arquivo (3 anos > 2); data_documento
      // há 1 ano (> 6 meses).
      await seed.document({ ...base, dossieId: dossieAbertoEmArquivoEncerrado.id });
      await seed.document({
        departamentoId: departamento.id,
        temporalidadeId: porDataDocumento.id,
        dataDocumento: anosAtras(1),
      });
      // Não aptos.
      await seed.document({ ...base, dossieId: dossieEncerradoRecente.id }); // Dossiê prevalece: 1 ano < 2
      await seed.document({ ...base, dossieId: dossieAbertoEmArquivoAberto.id }); // sem início
      await seed.document(base); // avulso por encerramento: sem início
      await seed.document({
        departamentoId: departamento.id,
        temporalidadeId: porDataDocumento.id,
        dataDocumento: mesesAtras(1),
      });
      await seed.document({
        ...base,
        dossieId: dossieAbertoEmArquivoEncerrado.id,
        fase: DOCUMENT_FASE.INTERMEDIARIA,
      });
      await seed.document({
        ...base,
        dossieId: dossieAbertoEmArquivoEncerrado.id,
        excluidoEm: new Date(),
      });

      await expect(repository.countAptosTransferencia(deTodos(departamento.id))).resolves.toBe(2);
    });

    it('should apply the access scope', async () => {
      const meu = await seed.department();
      const outro = await seed.department();
      const temporalidade = await seed.temporalidade({
        eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE,
        prazoCorrente: 2,
        prazoIntermediario: 3,
        unidade: UNIDADE_PRAZO.ANOS,
      });
      for (const departamento of [meu, outro]) {
        const arquivo = await seed.arquivo(departamento.id, anosAtras(3));
        const dossie = await seed.dossie({
          departamentoId: departamento.id,
          arquivoId: arquivo.id,
          dataEncerramento: null,
        });
        await seed.document({
          departamentoId: departamento.id,
          temporalidadeId: temporalidade.id,
          dossieId: dossie.id,
        });
      }

      await expect(repository.countAptosTransferencia(comPerfilEm(meu.id, meu.id))).resolves.toBe(1);
      await expect(repository.countAptosTransferencia(comPerfilEm(meu.id, outro.id))).resolves.toBe(0);
      await expect(repository.countAptosTransferencia(deTodos(meu.id))).resolves.toBe(1);
      await expect(repository.countAptosTransferencia(deTodos(outro.id))).resolves.toBe(1);
    });
  });

  describe('countAguardandoDestinacao', () => {
    it('should count Intermediária documents whose prazo intermediário, from the later of transferência and end of the corrente, has passed', async () => {
      const departamento = await seed.department();
      const temporalidade = await seed.temporalidade({
        eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE,
        prazoCorrente: 2,
        prazoIntermediario: 3,
        unidade: UNIDADE_PRAZO.ANOS,
      });
      const base = {
        departamentoId: departamento.id,
        temporalidadeId: temporalidade.id,
        fase: DOCUMENT_FASE.INTERMEDIARIA,
      };
      const emDossieEncerradoHa = async (anos: number | null): Promise<{ readonly dossieId: string }> => {
        const dataEncerramento = anos === null ? null : anosAtras(anos);
        const { id } = await seed.dossie({ departamentoId: departamento.id, arquivoId: null, dataEncerramento });
        return { dossieId: id };
      };
      const cumprido = await emDossieEncerradoHa(7);
      await seed.document({ ...base, ...cumprido, faseDesde: anosAtras(4) });
      await seed.document({ ...base, ...cumprido, faseDesde: anosAtras(1) });
      await seed.document({ ...base, ...cumprido, faseDesde: anosAtras(4), fase: DOCUMENT_FASE.CORRENTE });
      // Transferidos cedo: o corrente terminou há 2 anos; no Dossiê aberto e no avulso, nem começou.
      await seed.document({ ...base, ...(await emDossieEncerradoHa(4)), faseDesde: anosAtras(4) });
      await seed.document({ ...base, ...(await emDossieEncerradoHa(null)), faseDesde: anosAtras(9) });
      await seed.document({ ...base, faseDesde: anosAtras(9) });

      await expect(repository.countAguardandoDestinacao(deTodos(departamento.id))).resolves.toBe(1);
    });
  });

  // Toda consulta do summary precisa executar no Postgres, para quem acessa todos e para quem não — é o que pega
  // erro de SQL cru (alias, coluna, bind), que os testes com repositório fake não veem.
  describe.each<[string, DashboardFiltro]>([
    ['quem acessa todos os departamentos', deTodos(crypto.randomUUID())],
    ['quem não tem perfil no departamento', comPerfilEm(crypto.randomUUID(), crypto.randomUUID())],
  ])('todas as consultas (%s)', (_nome, filtro) => {
    it('should execute every query without SQL errors', async () => {
      // Em sequência: a transação do teste usa uma única conexão.
      const consultas: ReadonlyArray<() => Promise<unknown>> = [
        () => repository.countTotal(filtro),
        () => repository.countByFase(filtro),
        () => repository.countByNivelAcesso(filtro),
        () => repository.countByDestinacaoFinal(filtro),
        () => repository.countByClasse(filtro),
        () => repository.countByTipoDocumental(filtro),
        () => repository.countArquivos(filtro),
        () => repository.countPendentesClassificacao(filtro),
        () => repository.countAptosTransferencia(filtro),
        () => repository.countAguardandoDestinacao(filtro),
        () => repository.countVencidos(filtro),
        () => repository.sumArmazenamentoBytes(filtro),
        () => repository.sumArmazenamentoEmpresaBytes(),
        () => repository.countCriadosPorMes(filtro, '2026-01'),
      ];
      for (const consulta of consultas) {
        await expect(consulta()).resolves.toBeDefined();
      }
    });
  });
});
