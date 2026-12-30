import { Arquivo, ArquivoDepartment, Document, DocumentAccessDepartment, DocumentAccessUser, Dossie, User } from '@ged/database';
import type { Acesso } from '@/modules/acesso/acesso';
import { podeNoArquivo, podeNoDossie } from '@/modules/acesso/acesso-ao-arquivo-e-dossie';
import { podeNoDocumento } from '@/modules/acesso/acesso-ao-documento';
import { ArquivosRepository } from '@/modules/arquivos/arquivos.repository';
import type {
  ConsultaDeArquivos,
  DossiesNoArquivo,
  PaginatedArquivos,
} from '@/modules/arquivos/interfaces/arquivo-repository.interface';
import type { CreateArquivoData } from '@/modules/arquivos/use-cases/create-arquivo.use-case';
import { DossiesRepository } from '@/modules/dossies/dossies.repository';
import type {
  ConsultaDeDossies,
  CreateDossieData,
  PaginatedDossies,
} from '@/modules/dossies/interfaces/dossie-repository.interface';
import type { BancoFalso } from './banco.fakes';

/*
 * Os repositórios de produção sobre o banco em memória. Só o que é SQL montado à mão fica simulado aqui, com
 * a mesma decisão de acesso; o SQL se prova no Postgres (`test/db`).
 */

function ve(banco: BancoFalso, acesso: Acesso, documento: Document): boolean {
  const doDocumento = ({ documentId }: { readonly documentId: string }) => documentId === documento.id;
  return podeNoDocumento(acesso, 'VISUALIZAR', {
    nivelAcesso: documento.nivelAcesso,
    departamentoId: documento.departamentoId,
    criadoPor: documento.criadoPor,
    departamentosAdicionais: banco.linhas(DocumentAccessDepartment).filter(doDocumento),
    pessoasLiberadas: banco.linhas(DocumentAccessUser).filter(doDocumento).map((l) => l.usuarioId),
    exclusaoPedidaPor: documento.exclusaoSolicitadaPor,
  });
}

export class DossiesEmMemoria extends DossiesRepository {
  constructor(private readonly banco: BancoFalso) {
    super(banco.repositorio(Dossie), banco.repositorio(Document));
  }

  private documentosDe(id: string): Document[] {
    return this.banco.linhas(Document).filter(({ dossieId }) => dossieId === id);
  }

  // A chave estrangeira do banco solta os documentos.
  override async delete(id: string, semClasseDesde: Date | null): Promise<void> {
    await super.delete(id, semClasseDesde);
    for (const documento of this.documentosDe(id)) documento.dossieId = null;
  }

  // Com os valores que o banco dá às colunas não informadas.
  override create(data: CreateDossieData): Promise<Dossie> {
    return super.create({ ...dossieAberto, ...data });
  }

  override findAll({ acesso, departamentoId, arquivoId }: ConsultaDeDossies): Promise<PaginatedDossies> {
    const data = this.banco.linhas(Dossie).filter(
      (dossie) =>
        podeNoDossie(acesso, 'VISUALIZAR', dossie) &&
        (departamentoId === undefined || dossie.departamentoId === departamentoId) &&
        (arquivoId === undefined || dossie.arquivoId === arquivoId),
    );
    return Promise.resolve({ data, total: data.length, page: 1, limit: 100 });
  }

  override async count(consulta: ConsultaDeDossies): Promise<number> {
    return (await this.findAll(consulta)).total;
  }

  override temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return Promise.resolve(this.documentosDe(id).some(({ fase }) => fase !== 'CORRENTE'));
  }

  override temDocumentoOculto(id: string, acesso: Acesso): Promise<boolean> {
    return Promise.resolve(this.documentosDe(id).some((documento) => !ve(this.banco, acesso, documento)));
  }

  override countDocumentsByDossie(ids: readonly string[], acesso: Acesso): Promise<Map<string, number>> {
    return Promise.resolve(
      new Map(ids.map((id) => [id, this.documentosDe(id).filter((d) => ve(this.banco, acesso, d)).length])),
    );
  }
}

export class ArquivosEmMemoria extends ArquivosRepository {
  constructor(private readonly banco: BancoFalso) {
    super(
      banco.repositorio(Arquivo),
      banco.repositorio(ArquivoDepartment),
      banco.repositorio(Dossie),
      banco.repositorio(Document),
      banco.repositorio(User),
    );
  }

  private dossiesDe(id: string): Dossie[] {
    return this.banco.linhas(Dossie).filter(({ arquivoId }) => arquivoId === id);
  }

  private documentosDe(id: string): Document[] {
    const dossies = new Set<string | null>(this.dossiesDe(id).map((dossie) => dossie.id));
    return this.banco.linhas(Document).filter(({ dossieId }) => dossieId !== null && dossies.has(dossieId));
  }

  override async findAll({ acesso, departamentoId }: ConsultaDeArquivos): Promise<PaginatedArquivos> {
    const visiveis = this.banco.linhas(Arquivo).filter((arquivo) => {
      const departamentosAdicionais = this.banco.linhas(ArquivoDepartment).filter((l) => l.arquivoId === arquivo.id);
      return (
        podeNoArquivo(acesso, 'VISUALIZAR', { departamentoId: arquivo.departamentoId, departamentosAdicionais }) &&
        (departamentoId === undefined ||
          [arquivo, ...departamentosAdicionais].some((dele) => dele.departamentoId === departamentoId))
      );
    });
    const lidos = await Promise.all(visiveis.map(({ id }) => this.findById(id)));
    const data = lidos.flatMap((arquivo) => (arquivo ? [arquivo] : []));
    return { data, total: data.length, page: 1, limit: 100 };
  }

  override async count(consulta: ConsultaDeArquivos): Promise<number> {
    return (await this.findAll(consulta)).total;
  }

  override countDossiesByArquivo(
    ids: readonly string[],
    acesso: Acesso,
    departamentoId?: string,
  ): Promise<Map<string, DossiesNoArquivo>> {
    return Promise.resolve(
      new Map(
        ids.map((id) => {
          const dossies = this.dossiesDe(id);
          const visiveis = dossies.filter(
            (dossie) =>
              podeNoDossie(acesso, 'VISUALIZAR', dossie) &&
              (departamentoId === undefined || dossie.departamentoId === departamentoId),
          );
          return [id, { visiveis: visiveis.length, temDossies: dossies.length > 0 }];
        }),
      ),
    );
  }

  override temDocumentoForaDaFaseCorrente(id: string): Promise<boolean> {
    return Promise.resolve(this.documentosDe(id).some(({ fase }) => fase !== 'CORRENTE'));
  }

  override temDocumentoOculto(id: string, acesso: Acesso): Promise<boolean> {
    return Promise.resolve(this.documentosDe(id).some((documento) => !ve(this.banco, acesso, documento)));
  }

  // A chave estrangeira do banco: um Arquivo com Dossiês não sai.
  override delete(id: string): Promise<void> {
    return this.dossiesDe(id).length > 0
      ? Promise.reject(Object.assign(new Error('violates foreign key constraint'), { code: '23503' }))
      : super.delete(id);
  }

  override findResponsavel(id: string): Promise<{ id: string; nome: string } | null> {
    const pessoa = this.banco.linhas(User).find((usuario) => usuario.id === id && usuario.isActive);
    return Promise.resolve(pessoa ? { id, nome: pessoa.name } : null);
  }
}

/** A gravação do Arquivo novo, sem a sequência do código, que é SQL. */
export function criarArquivoEm(banco: BancoFalso): (dados: CreateArquivoData) => Promise<Arquivo> {
  return ({ departamentosAdicionais, ...dados }) => {
    const sequencia = banco.linhas(Arquivo).length + 1;
    const arquivo = banco.inserir(Arquivo, {
      ...arquivoAberto(sequencia),
      ...dados,
      nivelAcesso: dados.nivelAcesso ?? 'RESTRITO',
      descricao: dados.descricao ?? null,
    });
    for (const adicional of departamentosAdicionais) {
      banco.inserir(ArquivoDepartment, { arquivoId: arquivo.id, ...adicional });
    }
    return Promise.resolve(arquivo);
  };
}

export const arquivoAberto = (sequencia: number): Partial<Arquivo> => ({
  codigo: `DON-2026-${sequencia}`,
  ano: 2026,
  sequencia,
  descricao: null,
  status: 'ABERTO',
  dataEncerramento: null,
  encerradoPorId: null,
  enderecamentoId: null,
  suporte: 'FISICO',
  responsavelId: null,
  dataAbertura: '2026-01-01',
});

export const dossieAberto = {
  descricao: null,
  status: 'ABERTO',
  dataEncerramento: null,
  arquivoId: null,
  classeId: null,
  temporalidadeId: null,
  interessadoNome: null,
  interessadoDocumento: null,
  dataAbertura: new Date('2026-01-01'),
} as const satisfies Partial<Dossie>;
