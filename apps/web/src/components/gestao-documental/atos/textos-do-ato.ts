import { TIPO_ATO, type AtoDto, type TipoAto } from '@ged/types';

interface TextosDoAto {
  /** O aviso depois do ato, com o número do papel que ele gerou. */
  readonly registrado: (numero: string) => string;
  readonly baixar: string;
  readonly emitidos: string;
  readonly nenhumEmitido: string;
  readonly agir: string;
  readonly instrucao: string;
  readonly titulo: string;
  readonly efeito: string;
  readonly confirmar: string;
  readonly confirmando: string;
  readonly ficheiro: string;
}

export const TEXTOS_DO_ATO: Readonly<Record<TipoAto, TextosDoAto>> = {
  [TIPO_ATO.TRANSFERENCIA]: {
    registrado: (numero) => `Guia de Transferência ${numero} registrada`,
    baixar: 'Baixar guia (PDF)',
    emitidos: 'Guias de Transferência emitidas',
    nenhumEmitido: 'Nenhuma Guia de Transferência emitida.',
    agir: 'Transferir e gerar guia',
    instrucao: 'Selecione os itens para transferi-los juntos, em uma só guia.',
    titulo: 'Transferir e gerar a guia?',
    efeito: 'Passa da Fase Corrente para a Intermediária. A data fica registrada, e o ato não pode ser desfeito por aqui.',
    confirmar: 'Transferir',
    confirmando: 'Transferindo…',
    ficheiro: 'guia-de-transferencia',
  },
  [TIPO_ATO.RECOLHIMENTO]: {
    registrado: (numero) => `Termo de Recolhimento ${numero} registrado`,
    baixar: 'Baixar termo (PDF)',
    emitidos: 'Termos de Recolhimento emitidos',
    nenhumEmitido: 'Nenhum Termo de Recolhimento emitido.',
    agir: 'Recolher e gerar termo',
    instrucao: 'Selecione os itens para recolhê-los juntos, em um só termo.',
    titulo: 'Recolher e gerar o termo?',
    efeito: 'Passa para a Fase Permanente e nunca mais pode ser eliminado. O ato não pode ser desfeito.',
    confirmar: 'Recolher',
    confirmando: 'Recolhendo…',
    ficheiro: 'termo-de-recolhimento',
  },
};

/** O número tem barra, que não vale em nome de ficheiro. */
export const pdfDoAto = ({ id, tipo, numero }: Pick<AtoDto, 'id' | 'tipo' | 'numero'>) => ({
  path: `/atos/${id}/pdf`,
  filename: `${TEXTOS_DO_ATO[tipo].ficheiro}-${numero.replace('/', '-')}.pdf`,
});
