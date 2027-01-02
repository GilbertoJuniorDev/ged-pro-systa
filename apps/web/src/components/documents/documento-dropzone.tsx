'use client';

import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FileText, Plus, Upload, X } from 'lucide-react';
import { cn, formatBytes } from '@/lib/utils';
import { EXTENSOES_ACEITAS, MAX_DOCUMENTOS, type DocumentoEscolhido } from './documentos-escolhidos';

interface Props {
  readonly documentos: readonly DocumentoEscolhido[];
  readonly erros: readonly string[];
  readonly onEscolher: (files: readonly File[]) => void;
  readonly onRemover: (id: string) => void;
  readonly disabled?: boolean;
  /** A lista, quando há mais de um. Recebe o remover, que devolve o foco. */
  readonly lista: (remover: (id: string) => void) => ReactNode;
}

/** Escolha dos Conteúdos a protocolar, um ou vários: arrastar ou clicar, com os limites de cada um. */
export function DocumentoDropzone({ documentos, erros, onEscolher, onRemover, disabled = false, lista }: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tituloRef = useRef<HTMLParagraphElement>(null);
  const [unico] = documentos;
  const varios = documentos.length > 1;

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (!disabled) onEscolher([...e.dataTransfer.files]);
  }

  function remover(id: string) {
    onRemover(id);
    // O botão sai da tela com o documento, e levaria o foco.
    tituloRef.current?.focus();
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <p ref={tituloRef} tabIndex={-1} className="mb-1.5 block text-sm text-muted-foreground focus:outline-none">
        {varios ? `Documentos (${documentos.length} de até ${MAX_DOCUMENTOS})` : 'Documento'}{' '}
        <span className="text-danger">*</span>
      </p>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={EXTENSOES_ACEITAS}
        className="sr-only"
        tabIndex={-1}
        aria-label="Documento"
        onChange={(e) => {
          onEscolher([...(e.target.files ?? [])]);
          // Escolher de novo o mesmo ficheiro também avisa.
          e.target.value = '';
        }}
      />
      {!unico && (
        <div
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            fileInputRef.current?.click();
          }}
          role="button"
          tabIndex={0}
          className={cn(
            'flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
            isDragging ? 'border-primary bg-primary-soft' : 'border-border hover:border-muted-foreground',
          )}
        >
          <Upload className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-muted-foreground">Arraste documentos ou clique para selecionar</p>
          <p className="text-xs text-muted-foreground">
            PDF, Word, Excel, imagens ou texto — máx. 25MB cada, até {MAX_DOCUMENTOS} por vez
          </p>
        </div>
      )}
      {unico && !varios && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3">
          <FileText className="h-8 w-8 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{unico.file.name}</p>
            <p className="text-xs text-muted-foreground">{formatBytes(unico.file.size)}</p>
          </div>
          <button
            type="button"
            onClick={() => remover(unico.id)}
            aria-label="Remover documento"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {varios && lista(remover)}
      {unico && documentos.length < MAX_DOCUMENTOS && (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            'mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-dashed px-4 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isDragging ? 'border-primary bg-primary-soft' : 'border-border',
          )}
        >
          <Plus className="size-4" aria-hidden="true" />
          Adicionar documentos
        </button>
      )}
      {erros.length > 0 && (
        <ul role="alert" className="mt-1 space-y-1 text-xs wrap-anywhere text-danger">
          {erros.map((erro) => (
            <li key={erro}>{erro}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
