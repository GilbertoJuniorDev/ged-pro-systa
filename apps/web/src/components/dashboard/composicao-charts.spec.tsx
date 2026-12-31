import type { ReactElement } from 'react';
import { render, screen, within } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { DocumentosPorClasseChart } from './documentos-por-classe-chart';
import { DocumentosPorDestinacaoChart } from './documentos-por-destinacao-chart';
import { DocumentosPorFaseChart } from './documentos-por-fase-chart';
import { DocumentosPorNivelAcessoChart } from './documentos-por-nivel-acesso-chart';
import { DocumentosPorTipoDocumentalChart } from './documentos-por-tipo-documental-chart';
import { comPerfil, perfilCom, TUDO_NO_DEPARTAMENTO } from '../../../test/perfil';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
let permissoes: readonly PermissaoDoDepartamento[];

const renderizar = (grafico: ReactElement) => render(grafico, comPerfil(perfilCom([{ ...FIN, permissoes }])));

/** O que o gráfico diz em texto, linha a linha. */
const linhas = (nome: string): string[] =>
  within(screen.getByRole('list', { name: nome }))
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');

const classe = (numero: number, total: number) => ({
  classeId: `c-${numero}`,
  codigo: `0${numero}`,
  nome: `Classe ${numero}`,
  total,
});

beforeEach(() => {
  permissoes = TUDO_NO_DEPARTAMENTO;
  (useSession as jest.Mock).mockReturnValue({ data: { user: { departamentoAtivo: FIN } }, status: 'authenticated' });
});

describe('Documentos por fase', () => {
  it('mostra as três Fases com o número de cada uma, inclusive a vazia', () => {
    renderizar(<DocumentosPorFaseChart data={{ corrente: 1102, intermediaria: 0, permanente: 39 }} />);

    expect(linhas('Documentos por fase')).toEqual(['Corrente1.102', 'Intermediária0', 'Permanente39']);
  });

  it('sem documentos, tem mensagem própria e nenhuma barra', () => {
    renderizar(<DocumentosPorFaseChart data={{ corrente: 0, intermediaria: 0, permanente: 0 }} />);

    expect(screen.getByText('Nenhum documento com Fase neste departamento.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});

describe('Documentos por nível de acesso', () => {
  it('mostra os três níveis em texto', () => {
    renderizar(<DocumentosPorNivelAcessoChart data={{ publico: 300, restrito: 30, sigiloso: 10 }} />);

    expect(linhas('Documentos por nível de acesso')).toEqual(['Público300', 'Restrito30', 'Sigiloso10']);
  });
});

describe('Documentos por destinação final', () => {
  const destinacao = (
    data: { guardaPermanente: number; eliminacao: number },
    totalDocumentos: number,
    itensSemClasse: number,
  ) =>
    renderizar(
      <DocumentosPorDestinacaoChart
        data={data}
        totalDocumentos={totalDocumentos}
        itensSemClasse={itensSemClasse}
      />,
    );

  it('diz quantos documentos ficam fora do gráfico e leva os itens sem Classe à fila', () => {
    destinacao({ guardaPermanente: 280, eliminacao: 1001 }, 1284, 5);

    expect(linhas('Documentos por destinação final')).toEqual(['Guarda permanente280', 'Eliminação1.001']);
    expect(screen.getByText(/3 documentos sem destinação definida não aparecem neste gráfico/)).toBeInTheDocument();
    expect(screen.getByText(/5 itens sem Classe na fila/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Classificar agora' })).toHaveAttribute(
      'href',
      '/documents/classificar-documentos',
    );
  });

  it('com documentos sem Classe, nunca diz que não há documento cadastrado', () => {
    destinacao({ guardaPermanente: 0, eliminacao: 0 }, 1, 1);

    expect(screen.queryByText(/nenhum documento cadastrado/i)).not.toBeInTheDocument();
    expect(screen.getByText('Nenhum documento com destinação definida.')).toBeInTheDocument();
    expect(screen.getByText(/1 documento sem destinação definida não aparece neste gráfico/)).toBeInTheDocument();
    expect(screen.getByText(/1 item sem Classe na fila/)).toBeInTheDocument();
  });

  it('com tudo classificado, não mostra aviso nem atalho', () => {
    destinacao({ guardaPermanente: 1, eliminacao: 2 }, 3, 0);

    expect(screen.queryByText(/sem Classe|sem destinação/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('informa o número, sem o atalho, a quem não pode abrir a fila', () => {
    permissoes = ['VISUALIZAR'];
    destinacao({ guardaPermanente: 1, eliminacao: 2 }, 5, 2);

    expect(screen.getByText(/2 itens sem Classe na fila/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('Documentos por Classe', () => {
  it('mostra código e nome de cada Classe e, à parte, os sem Classe', () => {
    renderizar(<DocumentosPorClasseChart data={[classe(1, 8), classe(2, 3)]} semClasse={2} />);

    expect(linhas('Documentos por Classe')).toEqual(['01 — Classe 18', '02 — Classe 23', 'Sem Classe2']);
  });

  it('agrupa as menores em Outros e diz quantas são, sem misturar os sem Classe', () => {
    const muitas = [20, 18, 16, 14, 12, 10, 8, 3, 2, 1].map((total, i) => classe(i + 1, total));
    renderizar(<DocumentosPorClasseChart data={muitas} semClasse={50} />);

    const textos = linhas('Documentos por Classe');
    expect(textos).toHaveLength(9);
    expect(textos.slice(6)).toEqual(['07 — Classe 78', 'Outros (3 Classes)6', 'Sem Classe50']);
  });

  it('com oito Classes mostra todas, sem um Outros de uma só', () => {
    const oito = [8, 7, 6, 5, 4, 3, 2, 1].map((total, i) => classe(i + 1, total));
    renderizar(<DocumentosPorClasseChart data={oito} semClasse={0} />);

    expect(linhas('Documentos por Classe')).toHaveLength(8);
    expect(screen.queryByText(/Outros/)).not.toBeInTheDocument();
  });

  it('sem documentos, tem mensagem própria', () => {
    renderizar(<DocumentosPorClasseChart data={[]} semClasse={0} />);

    expect(screen.getByText('Nenhum documento por Classe neste departamento.')).toBeInTheDocument();
  });
});

describe('Documentos por Tipo documental', () => {
  it('agrupa os menores em Outros e separa os sem Tipo documental', () => {
    const tipos = [9, 8, 7, 6, 5, 4, 3, 2, 1].map((total, i) => ({
      tipoDocumentalId: `t-${i}`,
      nome: `Tipo ${i}`,
      total,
    }));
    renderizar(<DocumentosPorTipoDocumentalChart data={tipos} semTipo={4} />);

    expect(linhas('Documentos por Tipo documental').slice(7)).toEqual([
      'Outros (2 Tipos documentais)3',
      'Sem Tipo documental4',
    ]);
  });

  it('sem documentos, tem mensagem própria', () => {
    renderizar(<DocumentosPorTipoDocumentalChart data={[]} semTipo={0} />);

    expect(
      screen.getByText('Nenhum documento por Tipo documental neste departamento.'),
    ).toBeInTheDocument();
  });
});
