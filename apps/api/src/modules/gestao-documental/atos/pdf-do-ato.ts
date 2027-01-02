import type { Ato, AtoItem } from '@ged/database';
import { TIPO_ATO, TIPO_ITEM } from '@ged/types';
import { dataHoraNoFusoDaInstancia, formatCnpj } from '@ged/utils';
import { numeroPorExtenso } from '../numeracao.repository';
import { ACESSO_RESTRITO, dataNoPdf, gerarPdf, SO_O_QUE_SE_VE, type LinhaDoPdf } from '../pdf/gerar-pdf';
import type { PdfPronto } from './atos.service';

const TEXTOS = {
  [TIPO_ATO.TRANSFERENCIA]: { titulo: 'Guia de Transferência', arquivo: 'guia-de-transferencia', assinam: ['Entregue por', 'Recebido por'] },
  [TIPO_ATO.RECOLHIMENTO]: { titulo: 'Termo de Recolhimento', arquivo: 'termo-de-recolhimento', assinam: ['Entregue por', 'Recebido por'] },
} as const;

export async function pdfDoAto(ato: Ato, visiveis: ReadonlySet<string>): Promise<PdfPronto> {
  const { titulo, arquivo, assinam } = TEXTOS[ato.tipo];
  const numero = numeroPorExtenso(ato);
  const itens = [...ato.itens].sort((a, b) => a.ordem - b.ordem);
  const conteudo = await gerarPdf({
    titulo: `${titulo} nº ${numero}`,
    empresa: ato.empresaNome,
    cnpj: ato.empresaCnpj && formatCnpj(ato.empresaCnpj),
    dados: [
      ['Departamento', ato.departamentoNome],
      ['Registrado por', ato.registradoPorNome],
      ['Data', dataHoraNoFusoDaInstancia(ato.registradoEm)],
      ...(ato.novaLocalizacao ? [['Nova localização', ato.novaLocalizacao] as const] : []),
      ...(ato.justificativa ? [['Justificativa', ato.justificativa] as const] : []),
      ['Itens', String(itens.length)],
      ['Documentos', String(visiveis.size)],
    ],
    colunas: [
      { titulo: 'Item', largura: 0.32 },
      { titulo: 'Protocolo', largura: 0.1 },
      { titulo: 'Classe', largura: 0.2 },
      { titulo: 'Início da contagem', largura: 0.1 },
      { titulo: 'Prazo cumprido em', largura: 0.12 },
      { titulo: 'Localização', largura: 0.16 },
    ],
    linhas: itens.flatMap((item) => linhasDoItem(item, visiveis)),
    notas: [SO_O_QUE_SE_VE],
    assinaturas: assinam.map((papel) => [papel, 'Nome, cargo e data'] as const),
  });
  return { nome: `${arquivo}-${numero.replace('/', '-')}.pdf`, conteudo };
}

function linhasDoItem(item: AtoItem, visiveis: ReadonlySet<string>): LinhaDoPdf[] {
  const oculto = item.itemTipo === TIPO_ITEM.DOCUMENTO && !visiveis.has(item.itemId);
  const prazo = item.cumpridoEm === null ? 'Contagem não iniciada' : dataNoPdf(item.cumpridoEm);
  const linha: LinhaDoPdf = {
    celulas: oculto
      ? [ACESSO_RESTRITO]
      : [
          item.itemTipo === TIPO_ITEM.DOSSIE ? `Dossiê: ${item.nome}` : item.nome,
          item.numeroProtocolo ?? '—',
          item.temporalidadeVersao === null ? item.classe : `${item.classe} (Temporalidade v${item.temporalidadeVersao})`,
          dataNoPdf(item.inicioContagem),
          item.antesDoPrazo ? `${prazo} (antes do prazo)` : prazo,
          item.localizacao ?? '—',
        ],
  };
  if (item.itemTipo === TIPO_ITEM.DOCUMENTO) return [linha];
  const dentro = item.documentos.filter(({ id }) => visiveis.has(id));
  return [linha, ...dentro.map(({ nome, numeroProtocolo }) => ({ celulas: [nome, numeroProtocolo], detalhe: true }))];
}
