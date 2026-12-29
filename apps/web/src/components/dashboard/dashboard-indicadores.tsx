'use client';

import {
  Archive,
  ArrowRightLeft,
  CalendarX,
  Files,
  FolderOpen,
  HardDrive,
  Hourglass,
  Lock,
  Tags,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { DOCUMENT_FASE, FILTRO_VALIDADE, MODO_USO, type PermissaoDoDepartamento } from '@ged/types';
import type { DashboardSummaryDto } from '@/types';
import { CONFIDENCIAIS } from '@/hooks/use-explorer-params';
import { usePermissions } from '@/hooks/use-permissions';
import { cn, formatBytes } from '@/lib/utils';
import { ArmazenamentoBarra } from './armazenamento-barra';
import { FILA_CLASSIFICAR } from './fila-classificar';
import { StatCard } from './stat-card';
import type { StatCardProps } from './stat-card';

interface Indicador extends StatCardProps {
  /** Permissão que a tela do atalho exige; sem ela, fica só o número. */
  readonly permissao?: PermissaoDoDepartamento;
  readonly detalhe?: ReactNode;
}

const DOCUMENTOS = '/documents?view=documentos';

/**
 * Os números do Departamento ativo, conforme o Modo de uso. Cada um é o total da lista que o
 * atalho abre: mude o filtro do atalho e o da contagem na API juntos.
 */
function indicadoresDoModo(resumo: DashboardSummaryDto): Indicador[] {
  const { usadoBytes, contratadoBytes } = resumo.armazenamentoEmpresa;
  const pendencia = (total: number) => (total > 0 ? 'warning' : 'success');

  const gerais: Indicador[] = [
    {
      title: 'Arquivos',
      value: resumo.totalArquivos,
      icon: Archive,
      tone: 'secondary',
      action: { href: '/documents/arquivos', label: 'Ver arquivos' },
    },
    {
      title: 'Documentos',
      value: resumo.totalDocumentos,
      icon: Files,
      tone: 'primary',
      action: { href: DOCUMENTOS, label: 'Ver acervo' },
    },
    {
      title: 'Armazenamento',
      value: formatBytes(usadoBytes),
      suffix: contratadoBytes === null ? undefined : `de ${formatBytes(contratadoBytes)}`,
      icon: HardDrive,
      tone: 'info',
      hint: 'Da empresa inteira, e não só deste departamento',
      detalhe: <ArmazenamentoBarra usadoBytes={usadoBytes} contratadoBytes={contratadoBytes} />,
    },
  ];
  const vencidos: Indicador = {
    title: 'Vencidos',
    value: resumo.documentosVencidos,
    icon: CalendarX,
    tone: resumo.documentosVencidos > 0 ? 'danger' : 'success',
    hint: 'Validade expirada',
    action: { href: `${DOCUMENTOS}&validade=${FILTRO_VALIDADE.VENCIDOS}`, label: 'Ver lista' },
  };

  if (resumo.modoUso === MODO_USO.RED) {
    return [
      ...gerais,
      vencidos,
      {
        title: 'Confidenciais',
        value: resumo.documentosConfidenciais,
        icon: Lock,
        tone: 'warning',
        hint: 'Restritos e sigilosos',
        action: { href: `${DOCUMENTOS}&conf=${CONFIDENCIAIS}`, label: 'Ver lista' },
      },
    ];
  }

  return [
    ...gerais,
    {
      title: 'Fase Corrente',
      value: resumo.documentosPorFase.corrente,
      icon: FolderOpen,
      tone: 'primary',
      hint: 'Documentos em uso frequente',
      action: { href: `${DOCUMENTOS}&fase=${DOCUMENT_FASE.CORRENTE}`, label: 'Ver lista' },
    },
    {
      title: 'Pendentes de classificação',
      value: resumo.itensPendentesClassificacao,
      icon: Tags,
      tone: pendencia(resumo.itensPendentesClassificacao),
      hint: 'Dossiês e documentos avulsos sem Classe',
      action: { href: FILA_CLASSIFICAR.href, label: 'Classificar' },
      permissao: FILA_CLASSIFICAR.permissao,
    },
    {
      title: 'Aptos para transferência',
      value: resumo.documentosAptosTransferencia,
      icon: ArrowRightLeft,
      tone: pendencia(resumo.documentosAptosTransferencia),
      hint: 'Prazo da Fase Corrente cumprido',
      action: { href: '/documents/transferencias?aptos=1', label: 'Transferir' },
      permissao: 'TRANSFERIR_RECOLHER',
    },
    {
      title: 'Aguardando destinação',
      value: resumo.documentosAguardandoDestinacao,
      icon: Hourglass,
      tone: pendencia(resumo.documentosAguardandoDestinacao),
      hint: 'Prazo da Fase Intermediária cumprido',
    },
    vencidos,
  ];
}

export function DashboardIndicadores({ resumo }: { readonly resumo: DashboardSummaryDto }) {
  const { temNoDepartamento } = usePermissions();
  const abreDocumentos = temNoDepartamento('VISUALIZAR');

  return (
    <ul
      aria-label="Indicadores"
      className={cn(
        'mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2',
        resumo.modoUso === MODO_USO.RED ? 'lg:grid-cols-3 xl:grid-cols-5' : 'lg:grid-cols-4',
      )}
    >
      {indicadoresDoModo(resumo).map(({ permissao, detalhe, action, ...indicador }, index) => (
        <li
          key={indicador.title}
          aria-label={indicador.title}
          className="animate-slide-up"
          style={{ animationDelay: `${index * 75}ms` }}
        >
          <StatCard
            {...indicador}
            action={
              abreDocumentos && (permissao === undefined || temNoDepartamento(permissao))
                ? action
                : undefined
            }
          >
            {detalhe}
          </StatCard>
        </li>
      ))}
    </ul>
  );
}
