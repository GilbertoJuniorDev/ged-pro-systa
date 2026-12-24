import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

export { formatBytes } from '@ged/utils';

/** Ensina ao merge os raios próprios de globals.css, para `rounded-lg rounded-card` não somar. */
const twMerge = extendTailwindMerge({
  extend: { theme: { borderRadius: ['control', 'card', 'dialog', 'pill'] } },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** 'AAAA-MM-DD' em 'DD/MM/AAAA', sem passar por Date, que mostraria a véspera no fuso do Brasil. */
export function formatarDataCivil(data: string): string {
  return data.slice(0, 10).split('-').reverse().join('/');
}

/** Texto para comparar em buscas: sem acentos, maiúsculas nem espaços nas pontas. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}
