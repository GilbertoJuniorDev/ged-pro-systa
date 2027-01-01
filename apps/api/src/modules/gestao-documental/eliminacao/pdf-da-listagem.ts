import type { ListagemEliminacao, ListagemItem } from '@ged/database';
import { TIPO_ITEM } from '@ged/types';
import { dataHoraNoFusoDaInstancia, formatCnpj } from '@ged/utils';
import type { PdfPronto } from '../atos/atos.service';
import { numeroPorExtenso } from '../numeracao.repository';
import { ACESSO_RESTRITO, dataNoPdf, gerarPdf, SO_O_QUE_SE_VE, type ColunaDoPdf, type LinhaDoPdf } from '../pdf/gerar-pdf';
import { itemVisivel } from './listagem';

export const PECAS_DA_LISTAGEM = ['listagem', 'edital', 'termo'] as const;
export type PecaDaListagem = (typeof PECAS_DA_LISTAGEM)[number];

type Dado = readonly [string, string];
type Assinatura = readonly [string, string];

interface Peca {
  readonly titulo: string;
  readonly arquivo: string;
  readonly dados: (listagem: ListagemEliminacao) => readonly Dado[];
  readonly paragrafos: (listagem: ListagemEliminacao) => readonly string[];
  readonly notas: readonly string[];
}

const quando = (instante: Date | null): string => (instante === null ? '—' : dataHoraNoFusoDaInstancia(instante));

const PECAS: Readonly<Record<PecaDaListagem, Peca>> = {
  listagem: {
    titulo: 'Listagem de Eliminação',
    arquivo: 'listagem-de-eliminacao',
    dados: (listagem) => [
      ['Montada por', `${listagem.montadaPorNome}, em ${quando(listagem.montadaEm)}`],
      ...(listagem.decididaEm
        ? [[listagem.motivoRecusa === null ? 'Aprovada por' : 'Recusada por', `${listagem.decididaPorNome ?? '—'}, em ${quando(listagem.decididaEm)}`] as const]
        : []),
      ...(listagem.motivoRecusa ? [['Motivo da recusa', listagem.motivoRecusa] as const] : []),
      ...(listagem.canceladaEm ? [['Cancelada por', `${listagem.canceladaPorNome ?? '—'}, em ${quando(listagem.canceladaEm)}`] as const] : []),
    ],
    paragrafos: () => [],
    notas: [],
  },
  edital: {
    titulo: 'Edital de Ciência de Eliminação',
    arquivo: 'edital-de-ciencia',
    dados: (listagem) => [
      ['Publicado em', quando(listagem.editalPublicadoEm)],
      ['Prazo para manifestação', `até ${dataNoPdf(listagem.editalAte)}, inclusive`],
    ],
    paragrafos: (listagem) => [
      `Faz-se saber a quem possa interessar que, depois de ${dataNoPdf(listagem.editalAte)}, ${listagem.empresaNome ?? 'esta empresa'} eliminará os documentos relacionados abaixo, do departamento ${listagem.departamentoNome}, que cumpriram os prazos de guarda e foram avaliados para eliminação.`,
      'Até essa data, inclusive, os interessados podem se manifestar junto à empresa.',
    ],
    notas: [],
  },
  termo: {
    titulo: 'Termo de Eliminação',
    arquivo: 'termo-de-eliminacao',
    dados: (listagem) => [
      ['Aprovada por', `${listagem.decididaPorNome ?? '—'}, em ${quando(listagem.decididaEm)}`],
      ...(listagem.editalPublicadoEm
        ? [['Edital', `publicado em ${quando(listagem.editalPublicadoEm)}, com prazo até ${dataNoPdf(listagem.editalAte)}`] as const]
        : []),
      ['Executada por', `${listagem.executadaPorNome ?? '—'}, em ${quando(listagem.executadaEm)}`],
    ],
    paragrafos: (listagem) => [
      `Em ${quando(listagem.executadaEm)}, foram eliminados os documentos relacionados abaixo, que cumpriram os prazos de guarda e foram avaliados para eliminação.`,
    ],
    // ADR 0001: o versioning do Storage guarda o que se apaga por até 90 dias.
    notas: [
      'Os documentos saíram do sistema na data da execução. Cópias dos arquivos podem permanecer no armazenamento por até 90 dias, sem acesso pelo sistema, e depois são apagadas.',
    ],
  },
};

const COLUNAS: readonly ColunaDoPdf[] = [
  { titulo: 'Item', largura: 0.3 },
  { titulo: 'Protocolo', largura: 0.1 },
  { titulo: 'Classe', largura: 0.2 },
  { titulo: 'Datas-limite', largura: 0.14 },
  { titulo: 'Prazo cumprido em', largura: 0.1 },
  { titulo: 'Suporte e descarte', largura: 0.16 },
];

export async function pdfDaListagem(peca: PecaDaListagem, listagem: ListagemEliminacao, visiveis: ReadonlySet<string>): Promise<PdfPronto> {
  const { titulo, arquivo, dados, paragrafos, notas } = PECAS[peca];
  const numero = numeroPorExtenso(listagem);
  const conteudo = await gerarPdf({
    titulo: `${titulo} nº ${numero}`,
    empresa: listagem.empresaNome,
    cnpj: listagem.empresaCnpj && formatCnpj(listagem.empresaCnpj),
    dados: [
      ['Departamento', listagem.departamentoNome],
      ...dados(listagem),
      ['Itens', String(listagem.itens.length)],
      ['Documentos', String(visiveis.size)],
    ],
    paragrafos: paragrafos(listagem),
    colunas: COLUNAS,
    linhas: listagem.itens.flatMap((item) => linhasDoItem(item, visiveis)),
    notas: [...notas, SO_O_QUE_SE_VE],
    assinaturas: assinaturas(peca, listagem),
  });
  return { nome: `${arquivo}-${numero.replace('/', '-')}.pdf`, conteudo };
}

// A Comissão copiada na aprovação; sem ela, quem respondeu pelos atos no sistema.
function assinaturas(peca: PecaDaListagem, listagem: ListagemEliminacao): readonly Assinatura[] {
  const { comissao } = listagem;
  if (comissao && comissao.length > 0) return comissao.map(({ nome, cargo }) => [nome, cargo] as const);
  return [
    ...(peca === 'termo' && listagem.executadaPorNome ? [[listagem.executadaPorNome, 'Executou a eliminação'] as const] : []),
    ...(listagem.decididaPorNome && listagem.motivoRecusa === null ? [[listagem.decididaPorNome, 'Aprovou a Listagem'] as const] : []),
  ];
}

function linhasDoItem(item: ListagemItem, visiveis: ReadonlySet<string>): LinhaDoPdf[] {
  const { documentos, oculto, dataInicial, dataFinal } = itemVisivel(item, visiveis);
  if (oculto) return [{ celulas: [ACESSO_RESTRITO] }];
  const dossie = item.itemTipo === TIPO_ITEM.DOSSIE;
  const suporte = item.temSuporteFisico ? 'Tem itens em papel' : 'Só digital';
  const linha: LinhaDoPdf = {
    celulas: [
      dossie ? `Dossiê: ${item.nome}` : item.nome,
      item.numeroProtocolo ?? '—',
      `${item.classe} (Temporalidade v${item.temporalidadeVersao})`,
      dataInicial === '' ? '—' : dataInicial === dataFinal ? dataNoPdf(dataInicial) : `${dataNoPdf(dataInicial)} a ${dataNoPdf(dataFinal)}`,
      dataNoPdf(item.cumpridoEm),
      item.metodoDescarte ? `${suporte}. Descarte: ${item.metodoDescarte}` : suporte,
    ],
  };
  return dossie
    ? [linha, ...documentos.map(({ nome, numeroProtocolo }) => ({ celulas: [nome, numeroProtocolo], detalhe: true }))]
    : [linha];
}
