'use client';

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import type { DocumentoProtocoladoDto } from '@/types';
import { useAuth } from '@/hooks/use-auth';
import { usePermissions } from '@/hooks/use-permissions';
import { ComprovanteProtocolo } from '@/components/documents/comprovante-protocolo';
import { UploadDocumentForm } from '@/components/documents/upload-document-form';
import { EmptyState } from '@/components/ui/empty-state';

export function UploadPageClient() {
  const [registrado, setRegistrado] = useState<DocumentoProtocoladoDto | null>(null);
  const { user } = useAuth();
  const { temNoDepartamento } = usePermissions();
  // Uma releitura da sessão que falha a deixa vazia: não é falta de permissão, nem motivo para
  // desmontar o formulário e perder o que foi digitado.
  const podeProtocolar = !user || temNoDepartamento('PROTOCOLAR');
  // Outra aba pode trocar de departamento, ou o perfil mudar, com o formulário preenchido: ele se
  // esconde, e volta como estava quando a pessoa puder protocolar de novo.
  const [abriu, setAbriu] = useState(podeProtocolar);
  if (podeProtocolar && !abriu) setAbriu(true);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  // O que já foi protocolado, com os números, não se esconde de quem o enviou.
  const [loteAberto, setLoteAberto] = useState(false);
  const visivel = podeProtocolar || loteAberto;

  // Um formulário em branco a cada vez.
  const [vez, setVez] = useState(0);

  function protocolarOutro() {
    flushSync(() => {
      setRegistrado(null);
      setVez(vez + 1);
    });
    tituloRef.current?.focus();
  }

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6">
          <Link
            href="/documents"
            className="inline-flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            ← Acervo
          </Link>
          <h1 ref={tituloRef} tabIndex={-1} className="text-2xl font-bold text-foreground focus:outline-none">
            Protocolo
          </h1>
          {!registrado && podeProtocolar && (
            <p className="text-muted-foreground">
              Registre a entrada de um ou mais documentos e receba o Número de protocolo de cada um.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6">
          {registrado ? (
            <ComprovanteProtocolo documento={registrado} onNovo={protocolarOutro} />
          ) : (
            <>
              {!visivel && <EmptyState title="Você não tem permissão para protocolar documentos." />}
              {abriu && (
                <div hidden={!visivel}>
                  <UploadDocumentForm key={vez} onRegistrado={setRegistrado} onNovo={protocolarOutro} onLote={setLoteAberto} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
