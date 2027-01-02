import type { DataSource } from 'typeorm';
import {
  Arquivo,
  ArquivoDepartment,
  Classe,
  Department,
  Document,
  DocumentAccessDepartment,
  DocumentAccessUser,
  Dossie,
  Perfil,
  Temporalidade,
  User,
  UserDepartment,
} from '@ged/database';
import type { JwtPayload, PermissaoDoDepartamento } from '@ged/types';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import { ClassesRepository } from '@/modules/classes/classes.repository';
import { ClassesService } from '@/modules/classes/classes.service';
import { TemporalidadesRepository } from '@/modules/classes/temporalidades.repository';
import { DocumentsRepository } from '@/modules/documents/documents.repository';
import { DocumentsService } from '@/modules/documents/documents.service';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import { DossiesService } from '@/modules/dossies/dossies.service';
import { ItensDaGestaoRepository } from '@/modules/gestao-documental/itens/itens-da-gestao.repository';
import { ItensDaGestaoService } from '@/modules/gestao-documental/itens/itens-da-gestao.service';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';
import { tornarSuperAdmin } from './super-admin';

const GESTAO = ['VISUALIZAR', 'TRANSFERIR_RECOLHER', 'MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'] as const;

/** Quem trabalha nos testes da Gestão documental. As permissões são no Financeiro. */
const PESSOAS = {
  gestora: GESTAO,
  aprovador: GESTAO,
  comSigilosos: [...GESTAO, 'ACESSAR_SIGILOSOS'],
  soTransfere: ['VISUALIZAR', 'TRANSFERIR_RECOLHER'],
  soMonta: ['VISUALIZAR', 'MONTAR_ELIMINACAO'],
  soAprova: ['VISUALIZAR', 'APROVAR_ELIMINACAO'],
  leitora: ['VISUALIZAR'],
  deFora: [],
  systa: [],
} as const satisfies Record<string, readonly PermissaoDoDepartamento[]>;
export type PessoaDaGestao = keyof typeof PESSOAS;

/** Cumpridos há anos: transferido em 2012, com um ano de Corrente e um de Intermediária. */
const CUMPRIDO = { dataDocumento: '2010-01-15', fase: 'INTERMEDIARIA', faseDesde: '2012-03-10' } as const;

type DadosDoDocumento = Omit<Partial<Document>, 'dataDocumento' | 'faseDesde' | 'validade'> & {
  readonly dataDocumento?: string;
  readonly faseDesde?: string;
  readonly validade?: string;
};

/**
 * Um Acervo num banco próprio, com as pessoas e os perfis de verdade: os atos usam transações e travas, que
 * não se provam com tudo dentro de uma transação revertida.
 */
export class AcervoDaGestao {
  private readonly pessoas = new Map<PessoaDaGestao, string>();
  private sequencia = 0;
  readonly contaAtual: ContaAtualService;
  readonly itens: ItensDaGestaoService;
  readonly documents: DocumentsService;
  readonly dossies: DossiesService;
  fin = '';
  rh = '';
  /** Destinação Eliminação. */
  notas!: { readonly classe: Classe; readonly temporalidade: Temporalidade };
  /** Destinação Guarda permanente. */
  contratos!: { readonly classe: Classe; readonly temporalidade: Temporalidade };
  /** Conta do encerramento do Dossiê. */
  projetos!: { readonly classe: Classe; readonly temporalidade: Temporalidade };

  private constructor(private readonly banco: EmptyDatabase) {
    this.contaAtual = new ContaAtualService(banco.dataSource);
    this.itens = new ItensDaGestaoService(new ItensDaGestaoRepository(banco.dataSource), banco.dataSource, this.contaAtual);
    const { dataSource } = banco;
    const repo = <T extends object>(entidade: new () => T) => dataSource.getRepository(entidade);
    const noGed = { permite: (modos: readonly string[]) => Promise.resolve(modos.includes('GED')) } as never;
    const naoUsado = {} as never;
    const classes = new ClassesService(
      new ClassesRepository(repo(Classe)), new TemporalidadesRepository(repo(Temporalidade)), repo(Department), dataSource,
    );
    this.documents = new DocumentsService(
      new DocumentsRepository(repo(Document)), naoUsado, naoUsado, classes, repo(Dossie), repo(DocumentAccessDepartment),
      repo(DocumentAccessUser), dataSource, naoUsado, noGed, this.contaAtual,
    );
    this.dossies = new DossiesService(
      new DossiesRepository(repo(Dossie), repo(Document)), repo(Department),
      new ArquivosRepository(repo(Arquivo), repo(ArquivoDepartment), repo(Dossie), repo(Document), repo(User)),
      classes, naoUsado, noGed, this.contaAtual,
    );
  }

  static async criar(nome: string): Promise<AcervoDaGestao> {
    const banco = await createEmptyDatabase(nome);
    await banco.migrar();
    const acervo = new AcervoDaGestao(banco);
    await acervo.semear();
    return acervo;
  }

  get dataSource(): DataSource {
    return this.banco.dataSource;
  }

  destruir(): Promise<void> {
    return this.banco.destroy();
  }

  private async semear(): Promise<void> {
    const { manager } = this.dataSource;
    this.fin = (await manager.save(Department, { nome: 'Financeiro', sigla: 'FIN' })).id;
    this.rh = (await manager.save(Department, { nome: 'Recursos Humanos', sigla: 'RH' })).id;
    for (const [nome, permissoes] of Object.entries(PESSOAS) as [PessoaDaGestao, readonly PermissaoDoDepartamento[]][]) {
      const { id } = await manager.save(User, { name: `Pessoa ${nome}`, email: `${nome}@teste.local`, passwordHash: 'x' });
      this.pessoas.set(nome, id);
      if (permissoes.length === 0) continue;
      const perfil = await manager.save(Perfil, { nome: `Teste ${nome}`, escopo: 'DEPARTAMENTO', permissoes: [...permissoes] });
      await manager.save(UserDepartment, { usuarioId: id, departamentoId: this.fin, perfilId: perfil.id });
    }
    await tornarSuperAdmin(manager, this.id('systa'));
    this.notas = await this.classe('010', 'Notas fiscais', { destinacao: 'ELIMINACAO' });
    this.contratos = await this.classe('020', 'Contratos', { destinacao: 'GUARDA_PERMANENTE' });
    this.projetos = await this.classe('030', 'Projetos', { destinacao: 'ELIMINACAO', eventoInicio: 'ENCERRAMENTO_DOSSIE' });
  }

  private async classe(codigo: string, nome: string, temporalidade: Partial<Temporalidade>) {
    const { manager } = this.dataSource;
    const classe = await manager.save(Classe, { codigo, nome });
    return {
      classe,
      temporalidade: await manager.save(Temporalidade, {
        classeId: classe.id, versao: 3, prazoCorrente: 1, prazoIntermediario: 1, unidade: 'ANOS',
        eventoInicio: 'DATA_DOCUMENTO', vigenteDesde: '2009-01-01', ...temporalidade,
      } as Partial<Temporalidade>),
    };
  }

  id(pessoa: PessoaDaGestao): string {
    const id = this.pessoas.get(pessoa);
    if (!id) throw new Error(`Pessoa não gravada: ${pessoa}`);
    return id;
  }

  token(pessoa: PessoaDaGestao): JwtPayload {
    return { sub: this.id(pessoa), email: 'x@teste.local', superAdmin: false };
  }

  /** Avulso, na Intermediária e com os prazos cumpridos, previsto para Eliminação. */
  async documento(nome: string, dados: DadosDoDocumento = {}): Promise<Document> {
    this.sequencia += 1;
    return this.dataSource.manager.save(Document, {
      nome,
      ...CUMPRIDO,
      nivelAcesso: 'RESTRITO',
      origem: 'NATO_DIGITAL',
      departamentoId: this.fin,
      classeId: dados.dossieId ? null : this.notas.classe.id,
      temporalidadeId: this.notas.temporalidade.id,
      numeroProtocolo: `2095/${String(this.sequencia).padStart(6, '0')}`,
      arquivoNome: 'd.pdf',
      arquivoChave: `documentos/gestao-${this.sequencia}.pdf`,
      arquivoMimeType: 'application/pdf',
      arquivoTamanho: 10,
      ...dados,
    } as unknown as Partial<Document>) as Promise<Document>;
  }

  /** Na Fase Corrente, com o prazo dela cumprido. */
  corrente(nome: string, dados: DadosDoDocumento = {}): Promise<Document> {
    return this.documento(nome, { fase: 'CORRENTE', faseDesde: '2010-01-15', ...dados });
  }

  async dossie(nome: string, documentos: readonly DadosDoDocumento[], dados: Partial<Dossie> = {}): Promise<Dossie & { readonly documentos: Document[] }> {
    const dossie = await this.dataSource.manager.save(Dossie, {
      nome, departamentoId: this.fin, classeId: this.notas.classe.id, ...dados,
    });
    const gravados: Document[] = [];
    for (const [i, documento] of documentos.entries()) {
      gravados.push(await this.documento(`${nome}, peça ${i + 1}`, { ...documento, dossieId: dossie.id }));
    }
    return Object.assign(dossie, { documentos: gravados });
  }

  async liberar(documentId: string, pessoa: PessoaDaGestao): Promise<void> {
    await this.dataSource.manager.insert(DocumentAccessUser, { documentId, usuarioId: this.id(pessoa) });
  }

  gravado(id: string): Promise<Document | null> {
    return this.dataSource.manager.findOne(Document, { where: { id } });
  }

  /** Tira os itens e o que os atos gravaram; as pessoas e as Classes ficam. */
  async limpar(): Promise<void> {
    await this.dataSource.query(
      `TRUNCATE listagens_eliminacao, atos, gestao_sequencias, envios_para_avaliacao, avaliacoes, documents, dossies, arquivos, company CASCADE`,
    );
  }
}
