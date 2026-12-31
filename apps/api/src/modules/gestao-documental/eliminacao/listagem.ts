import { DESTINACAO_FINAL, type ListagemEliminacao, type ListagemItem } from '@ged/database';
import { DECISAO_AVALIACAO, STATUS_LISTAGEM, TIPO_ITEM, type AcaoNaListagem, type PermissaoDoDepartamento, type StatusListagem } from '@ged/types';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import { estaInativo, temNoDepartamento, type Acesso } from '../../acesso/acesso';
import { toIsoDate } from '../../documents/documents.service';
import { cumpriuOsPrazos, destinacaoPrevista, prazoDeGuarda, type ItemDaGestao } from '../itens/item-da-gestao';

/* As regras da Listagem de eliminação (docs/specs/gestao-documental.md, EL-01 a EL-06). */

interface RegraDaAcao {
  readonly permissoes: readonly PermissaoDoDepartamento[];
  readonly estados: readonly StatusListagem[];
  /** Quem montou não pode, nem o Super Admin. */
  readonly outraPessoa: boolean;
}

const { MONTADA, APROVADA, EM_EDITAL } = STATUS_LISTAGEM;

export const REGRAS_DA_ACAO: Readonly<Record<AcaoNaListagem, RegraDaAcao>> = {
  APROVAR: { permissoes: ['APROVAR_ELIMINACAO'], estados: [MONTADA], outraPessoa: true },
  RECUSAR: { permissoes: ['APROVAR_ELIMINACAO'], estados: [MONTADA], outraPessoa: true },
  PUBLICAR_EDITAL: { permissoes: ['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'], estados: [APROVADA], outraPessoa: false },
  EXECUTAR: { permissoes: ['APROVAR_ELIMINACAO'], estados: [APROVADA, EM_EDITAL], outraPessoa: true },
  CANCELAR: {
    permissoes: ['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'], estados: [MONTADA, APROVADA, EM_EDITAL], outraPessoa: false,
  },
};

const ACAO_EM_PALAVRAS: Readonly<Record<AcaoNaListagem, string>> = {
  APROVAR: 'aprovada',
  RECUSAR: 'recusada',
  PUBLICAR_EDITAL: 'levada a edital',
  EXECUTAR: 'executada',
  CANCELAR: 'cancelada',
};

const ESTADO_EM_PALAVRAS: Readonly<Record<StatusListagem, string>> = {
  MONTADA: 'aguarda aprovação',
  APROVADA: 'já foi aprovada',
  EM_EDITAL: 'já está em edital',
  EXECUTADA: 'já foi executada',
  RECUSADA: 'foi recusada',
  CANCELADA: 'foi cancelada',
};

/** O que a empresa exige agora só pode apertar o que valia na aprovação. */
export const exigeEdital = (listagem: ListagemEliminacao, exigeAgora: boolean): boolean =>
  exigeAgora || listagem.editalObrigatorio !== false;

/** Por que a Listagem, no estado em que está, não aceita a ação agora; nulo se aceita. */
export function recusaDoEstado(
  acao: AcaoNaListagem,
  listagem: ListagemEliminacao,
  exigeAgora: boolean,
  agora: Date,
): string | null {
  if (!REGRAS_DA_ACAO[acao].estados.includes(listagem.status)) {
    return `A Listagem ${ESTADO_EM_PALAVRAS[listagem.status]} e não pode ser ${ACAO_EM_PALAVRAS[acao]}`;
  }
  const precisaDeEdital = exigeEdital(listagem, exigeAgora);
  if (acao === 'PUBLICAR_EDITAL' && !precisaDeEdital) return 'A empresa não exige edital: a Listagem já pode ser executada';
  if (acao !== 'EXECUTAR') return null;
  const { editalAte } = listagem;
  if (editalAte === null) return precisaDeEdital ? 'Publique o edital antes de executar a Listagem' : null;
  // O último dia do prazo ainda é dos interessados: abre no dia seguinte, no fuso da instância.
  return hojeNoFusoDaInstancia(agora) > editalAte
    ? null
    : `O prazo do edital vai até ${editalAte.split('-').reverse().join('/')}, inclusive. A execução abre no dia seguinte`;
}

export function acoesPara(listagem: ListagemEliminacao, acesso: Acesso, exigeAgora: boolean, agora: Date): AcaoNaListagem[] {
  const { departamentoId } = listagem;
  if (estaInativo(acesso, departamentoId)) return [];
  const acoes: readonly AcaoNaListagem[] = ['APROVAR', 'RECUSAR', 'PUBLICAR_EDITAL', 'EXECUTAR', 'CANCELAR'];
  return acoes.filter((acao) => {
    const { permissoes, outraPessoa } = REGRAS_DA_ACAO[acao];
    return (
      permissoes.some((permissao) => temNoDepartamento(acesso, permissao, departamentoId)) &&
      !(outraPessoa && listagem.montadaPor === acesso.usuarioId) &&
      recusaDoEstado(acao, listagem, exigeAgora, agora) === null
    );
  });
}

/** O que impede eliminar o item, seja ao montar, seja ao executar; nulo se nada impede. */
export function recusaDeEliminar(item: ItemDaGestao, agora: Date): string | null {
  if (item.dentroDeDossie) return 'está em um Dossiê, que é eliminado inteiro';
  if (item.avaliacao?.decisao !== DECISAO_AVALIACAO.ELIMINAR) return 'não foi avaliado para eliminação';
  if (destinacaoPrevista(item) !== DESTINACAO_FINAL.ELIMINACAO) {
    return 'está previsto para guarda permanente e não pode ser eliminado';
  }
  if (!cumpriuOsPrazos(item, agora)) return 'não cumpriu os prazos de guarda na Fase Intermediária';
  return prazoDeGuarda(item, agora).regra === null ? 'está sem Classe ou sem Temporalidade' : null;
}

/** Se o item é o mesmo que entrou na Listagem, com os mesmos Documentos e a mesma decisão. */
export function continuaIgual(copia: ListagemItem, item: ItemDaGestao, departamentoId: string, agora: Date): boolean {
  const { regra } = prazoDeGuarda(item, agora);
  const agoraPorId = new Map(item.documentos.map((documento) => [documento.id, documento]));
  return (
    item.departamentoId === departamentoId &&
    item.nome === copia.nome &&
    item.avaliacao?.id === copia.avaliacaoId &&
    regra?.temporalidadeVersao === copia.temporalidadeVersao &&
    regra.cumpridoEm === copia.cumpridoEm &&
    agoraPorId.size === copia.documentos.length &&
    copia.documentos.every((antes) => {
      const documento = agoraPorId.get(antes.documentId);
      return (
        documento !== undefined &&
        documento.nome === antes.nome &&
        documento.numeroProtocolo === antes.numeroProtocolo &&
        documento.nivelAcesso === antes.nivelAcesso &&
        toIsoDate(documento.dataDocumento) === antes.dataDocumento &&
        documento.temporalidadeId === antes.temporalidadeId &&
        documento.arquivoChave === antes.arquivoChave
      );
    })
  );
}

/** O item como esta pessoa pode vê-lo: um Documento que ela não acessa não tem nome, Classe nem datas. */
export function itemVisivel(item: ListagemItem, visiveis: ReadonlySet<string>) {
  const documentos = item.documentos
    .filter(({ documentId }) => visiveis.has(documentId))
    .sort((a, b) => a.dataDocumento.localeCompare(b.dataDocumento) || a.numeroProtocolo.localeCompare(b.numeroProtocolo));
  return {
    documentos,
    oculto: item.itemTipo === TIPO_ITEM.DOCUMENTO && documentos.length === 0,
    dataInicial: documentos[0]?.dataDocumento ?? '',
    dataFinal: documentos.at(-1)?.dataDocumento ?? '',
  };
}
