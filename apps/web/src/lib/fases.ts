import type { DocumentFase } from '@/types';

// Rótulos das Fases do ciclo de vida (GED). No RED, Fase não aparece na interface.
export const FASE_LABEL: Record<DocumentFase, string> = {
  CORRENTE: 'Corrente',
  INTERMEDIARIA: 'Intermediária',
  PERMANENTE: 'Permanente',
};
