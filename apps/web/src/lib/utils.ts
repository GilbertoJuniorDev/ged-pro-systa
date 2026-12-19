import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Ensina ao merge os raios próprios de globals.css, para `rounded-lg rounded-card` não somar. */
const twMerge = extendTailwindMerge({
  extend: { theme: { borderRadius: ['control', 'card', 'dialog', 'pill'] } },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** 'AAAA-MM-DD' em 'DD/MM/AAAA', sem passar por Date, que mostraria a véspera no fuso do Brasil. */
export function formatarDataCivil(data: string): string {
  return data.slice(0, 10).split('-').reverse().join('/');
}
