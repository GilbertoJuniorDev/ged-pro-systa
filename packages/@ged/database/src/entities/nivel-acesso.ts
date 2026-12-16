// Nível de acesso (GLOSSARY.md): compartilhado por Arquivo, Dossiê e Documento. Fica em
// arquivo próprio para que as três entidades o importem sem dependência circular.
export const NIVEL_ACESSO = {
  PUBLICO: 'PUBLICO',
  RESTRITO: 'RESTRITO',
  SIGILOSO: 'SIGILOSO',
} as const;

export type NivelAcesso = (typeof NIVEL_ACESSO)[keyof typeof NIVEL_ACESSO];
