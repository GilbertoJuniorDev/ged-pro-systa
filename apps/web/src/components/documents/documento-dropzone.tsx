'use client';

import { useRef, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { formatBytes } from '@/lib/utils';

const ALLOWED_EXTENSIONS = '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt';
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'text/plain',
];
const MAX_FILE_SIZE = 26_214_400; // 25MB — mesmo limite do backend

interface Props {
  readonly file: File | null;
  readonly fileError: string | null;
  readonly onFileChange: (file: File | null) => void;
  readonly onFileError: (mensagem: string | null) => void;
  readonly disabled?: boolean;
}

/** Escolha do Conteúdo a protocolar: arrastar ou clicar, com os limites de tipo e tamanho. */
export function DocumentoDropzone({ file, fileError, onFileChange, onFileError, disabled = false }: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function validateAndSetFile(candidate: File | undefined | null) {
    if (!candidate) return;
    if (candidate.size > MAX_FILE_SIZE) {
      onFileError('Documento maior que 25MB. Escolha um documento menor.');
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(candidate.type)) {
      onFileError('Tipo de documento não permitido. Use PDF, Word, Excel, imagens ou texto.');
      return;
    }
    onFileError(null);
    onFileChange(candidate);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    if (e.dataTransfer.files.length > 1) {
      onFileError('Protocole um documento por vez.');
      return;
    }
    validateAndSetFile(e.dataTransfer.files[0]);
  }

  return (
  <div>
    <p className="block text-sm text-muted-foreground mb-1.5">
      Documento <span className="text-danger">*</span>
    </p>
    <input
      ref={fileInputRef}
      type="file"
      accept={ALLOWED_EXTENSIONS}
      className="sr-only"
      tabIndex={-1}
      aria-label="Documento"
      onChange={(e) => {
        validateAndSetFile(e.target.files?.[0]);
        // Escolher de novo o mesmo ficheiro também avisa.
        e.target.value = '';
      }}
    />
    {file ? (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3">
        <FileText className="h-8 w-8 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
          <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            onFileChange(null);
            onFileError(null);
          }}
          aria-label="Remover documento"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    ) : (
      <div
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          fileInputRef.current?.click();
        }}
        role="button"
        tabIndex={0}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          isDragging
            ? 'border-primary bg-primary-soft'
            : 'border-border hover:border-muted-foreground'
        }`}
      >
        <Upload className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium text-muted-foreground">
          Arraste um documento ou clique para selecionar
        </p>
        <p className="text-xs text-muted-foreground">
          PDF, Word, Excel, imagens ou texto — máx. 25MB
        </p>
      </div>
    )}
    {fileError && <p role="alert" className="text-danger text-xs mt-1">{fileError}</p>}
  </div>
  );
}
