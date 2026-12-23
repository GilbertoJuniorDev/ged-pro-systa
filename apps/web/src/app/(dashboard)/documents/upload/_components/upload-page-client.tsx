'use client';

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import type { DocumentoProtocoladoDto } from '@/types';
import { ComprovanteProtocolo } from '@/components/documents/comprovante-protocolo';
import { UploadDocumentForm } from '@/components/documents/upload-document-form';

export function UploadPageClient() {
  const [registrado, setRegistrado] = useState<DocumentoProtocoladoDto | null>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  function protocolarOutro() {
    flushSync(() => setRegistrado(null));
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
            Protocolar Documento
          </h1>
          {!registrado && (
            <p className="text-muted-foreground">
              Registre a entrada de um documento e receba o Número de protocolo.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6">
          {registrado ? (
            <ComprovanteProtocolo documento={registrado} onNovo={protocolarOutro} />
          ) : (
            <UploadDocumentForm onRegistrado={setRegistrado} />
          )}
        </div>
      </div>
    </main>
  );
}
