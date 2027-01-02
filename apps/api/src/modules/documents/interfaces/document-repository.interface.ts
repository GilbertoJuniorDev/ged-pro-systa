import type { NivelAcesso, Document, DocumentFase } from '@ged/database';
import type { FiltroValidade } from '@ged/types';
import type { Acesso } from '../../acesso/acesso';
import type { FundamentoGravado } from '../fundamento';

// Declared here (a leaf module) rather than in documents.service.ts to avoid a circular
// require: upload-document.use-case.ts needs this token but documents.service.ts also
// needs a real (non-type-only) import of UploadDocumentUseCase for constructor DI, which
// would create a cycle if this constant lived in documents.service.ts. documents.service.ts
// re-exports this so `import { DOCUMENT_REPOSITORY } from './documents.service'` still works.
export const DOCUMENT_REPOSITORY = 'DOCUMENT_REPOSITORY';

// Relações que toda resposta de Documento precisa: a Classe própria (avulso), a do
// Dossiê (documento em Dossiê), a versão de Temporalidade aplicada (base dos vencimentos)
// e o Arquivo do Dossiê (seu encerramento também inicia a contagem e arquiva no RED).
export const DOCUMENT_RELATIONS = [
  'classe',
  'temporalidade',
  'dossie',
  'dossie.classe',
  'dossie.arquivo',
  'tipoDocumental',
];

export interface CreateDocumentData {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly validade?: Date | null;
  readonly nivelAcesso: NivelAcesso;
  readonly departamentoId: string | null;
  readonly classeId: string | null;
  readonly temporalidadeId: string | null;
  readonly dossieId?: string | null;
  readonly fase: DocumentFase;
  readonly faseDesde: Date;
  readonly arquivoNome: string;
  readonly arquivoChave: string;
  readonly arquivoMimeType: string;
  readonly arquivoTamanho: number;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  readonly criadoPor?: string | null;
}

export interface UpdateDocumentData extends Partial<FundamentoGravado> {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly validade?: Date | null;
  readonly nivelAcesso?: NivelAcesso;
  readonly departamentoId?: string;
  readonly classeId?: string | null;
  readonly temporalidadeId?: string | null;
  readonly semClasseDesde?: Date;
  readonly dossieId?: string | null;
  readonly isActive?: boolean;
  readonly fase?: DocumentFase;
  readonly faseDesde?: Date;
  readonly destaque?: boolean;
  readonly exigeCadastro?: boolean;
  // Lixeira: os três juntos — preenchidos ao excluir, limpos ao restaurar.
  readonly excluidoEm?: Date | null;
  readonly motivoExclusao?: string | null;
  readonly excluidoPor?: string | null;
  // Exclusão pendente (GED): os três juntos — preenchidos ao pedir, limpos ao decidir.
  readonly exclusaoSolicitadaEm?: Date | null;
  readonly exclusaoSolicitadaPor?: string | null;
  readonly motivoExclusaoSolicitada?: string | null;
}

export interface DocumentQueryFilter {
  readonly departamentoId?: string;
  // Com departamentoId, a lista traz também os compartilhados com ele. `true` tira esses: o que está pendente é só
  // do dono. As filas que o próprio filtro identifica (Lixeira, Exclusões, Classificar, aptos) já são assim.
  readonly soDoDono?: boolean;
  // Com departamentoId, soma os documentos sem departamento que a pessoa pode ver.
  readonly incluirSemDepartamento?: boolean;
  readonly dossieId?: string;
  // Quando true, restringe a listagem a documentos sem dossiê (dossieId IS NULL).
  // Mutuamente exclusivo com dossieId — ver DocumentsService.findAll.
  readonly semDossie?: boolean;
  // Classe própria do documento ou a do seu Dossiê.
  readonly classeId?: string;
  // Quando true, só documentos sem Classe própria (com semDossie: fila Classificar documentos).
  readonly semClasse?: boolean;
  // Quando true, só documentos com Classe, própria ou do Dossiê.
  readonly comClasse?: boolean;
  readonly fase?: DocumentFase;
  // Quando true, só os aptos para transferência (ver ciclo-de-vida-sql.ts).
  readonly aptoTransferencia?: boolean;
  // Um ou mais níveis.
  readonly nivelAcesso?: readonly NivelAcesso[];
  // Ver validade.ts.
  readonly validade?: FiltroValidade;
  readonly search?: string;
  // Documento na Lixeira nunca aparece nas listas; `true` lista só a Lixeira.
  readonly lixeira?: boolean;
  // Quando true, só documentos com pedido de exclusão pendente (GED).
  readonly exclusaoPendente?: boolean;
  readonly page?: number;
  readonly limit?: number;
}

// Os filtros mais quem consulta: toda lista e todo total trazem só os Documentos que a pessoa vê.
export interface ConsultaDeDocumentos extends DocumentQueryFilter {
  readonly acesso: Acesso;
}

export interface PedidoDeExclusaoLido {
  readonly solicitadaEm: Date;
  readonly solicitadaPor: string | null;
}

export interface PaginatedDocuments {
  readonly data: Document[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

// Do departamento e de quem protocolou, só os nomes. Nulos sem departamento, ou se o usuário foi
// removido ou não há registro dele.
export interface NomesDoDocumento {
  readonly departamentoNome: string | null;
  readonly protocoladoPor: string | null;
}

export interface IDocumentRepository {
  findAll(consulta: ConsultaDeDocumentos): Promise<PaginatedDocuments>;
  // Quantos documentos `findAll` traz, em todas as páginas, com o mesmo filtro.
  count(consulta: ConsultaDeDocumentos): Promise<number>;
  findById(id: string): Promise<Document | null>;
  findNomes(id: string): Promise<NomesDoDocumento>;
  create(data: CreateDocumentData): Promise<Document>;
  update(id: string, data: UpdateDocumentData): Promise<Document>;
  // Escrita condicional sobre um pedido de exclusão: só grava se o documento continua fora da
  // Lixeira com o MESMO pedido pendente que foi lido (mesmo solicitadaEm e solicitadaPor).
  // `null` = o pedido mudou no meio do caminho (decidido, cancelado ou substituído).
  atualizarSePedidoPendente(
    id: string,
    pedido: PedidoDeExclusaoLido,
    data: UpdateDocumentData,
  ): Promise<Document | null>;
  // Tira da Lixeira só se o documento ainda está nela. `null` = já não está (purgado ou
  // restaurado por outra requisição).
  restaurarDaLixeira(id: string): Promise<Document | null>;
  // Na Lixeira desde antes de `limite` — candidatos à purga definitiva.
  findExpiradosNaLixeira(limite: Date): Promise<Document[]>;
  // Exclusão definitiva: só apaga se, neste instante, o documento continua na Lixeira desde
  // antes de `limite`. Devolve o Nível de acesso que ele tinha ao ser apagado; `null` = não apagou
  // (restaurado, excluído de novo ou já apagado).
  apagarSeExpirado(id: string, limite: Date): Promise<NivelAcesso | null>;
}
