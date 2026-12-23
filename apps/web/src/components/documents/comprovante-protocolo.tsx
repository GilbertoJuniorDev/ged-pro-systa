'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { dataHoraNoFusoDaInstancia } from '@ged/utils';
import type { DocumentoProtocoladoDto } from '@/types';
import { useDepartmentName } from '@/hooks/use-active-department';
import { InfoNote } from '@/components/ui/info-note';

function Item({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm wrap-anywhere text-foreground">{children}</dd>
    </div>
  );
}

export type DocumentoDoComprovante = Pick<
  DocumentoProtocoladoDto,
  | 'id'
  | 'nome'
  | 'numeroProtocolo'
  | 'createdAt'
  | 'departamentoId'
  | 'tipoDocumental'
  | 'hashSha256'
  | 'jaRegistrado'
>;

interface Props {
  /** O que a API devolveu ao registrar, nunca o que foi digitado. */
  readonly documento: DocumentoDoComprovante;
  readonly onNovo: () => void;
}

/** Comprovante da entrada de um documento: número, data e hora como o servidor os registrou. */
export function ComprovanteProtocolo({ documento, onNovo }: Props) {
  const nomeDoDepartamento = useDepartmentName();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  // O formulário, com o foco, saiu da tela.
  useEffect(() => tituloRef.current?.focus(), []);

  return (
    <section aria-labelledby="comprovante-titulo" className="space-y-6">
      <div className="flex items-center gap-3">
        <CircleCheck className="size-7 shrink-0 text-success" aria-hidden="true" />
        <h2
          id="comprovante-titulo"
          ref={tituloRef}
          tabIndex={-1}
          className="text-lg font-semibold text-foreground focus:outline-none"
        >
          Documento protocolado
        </h2>
      </div>

      {documento.jaRegistrado && (
        <InfoNote>
          <p>
            Este documento já tinha sido registrado na tentativa anterior, e não foi criado de novo. Se você mudou
            algum campo depois dela, a mudança não foi gravada: confira em Ver documento.
          </p>
        </InfoNote>
      )}

      <dl className="space-y-5">
        <div className="grid grid-cols-1 gap-5 rounded-control border border-border bg-foreground/5 p-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">Número de protocolo</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">{documento.numeroProtocolo}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Data e hora do registro</dt>
            <dd className="mt-0.5 text-base text-foreground">
              {`${dataHoraNoFusoDaInstancia(new Date(documento.createdAt))} (horário de Brasília)`}
            </dd>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Item label="Nome">{documento.nome}</Item>
          <Item label="Tipo documental">{documento.tipoDocumental?.nome ?? 'Não informado'}</Item>
          <Item label="Departamento">{nomeDoDepartamento(documento.departamentoId) ?? '—'}</Item>
        </div>
        {documento.hashSha256 && (
          <Item label="Hash SHA-256 do documento recebido">
            <span className="font-mono text-xs">{documento.hashSha256}</span>
          </Item>
        )}
      </dl>

      <p className="text-sm text-muted-foreground">
        Este comprovante mostra a entrada do documento no sistema. Não é certificado digital, assinatura eletrônica nem
        carimbo do tempo.
      </p>

      <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onNovo}
          className="min-h-11 cursor-pointer rounded-pill border border-border px-5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Protocolar outro documento
        </button>
        <Link
          href={`/documents/${documento.id}`}
          className="flex min-h-11 items-center justify-center rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          Ver documento
        </Link>
      </div>
    </section>
  );
}
