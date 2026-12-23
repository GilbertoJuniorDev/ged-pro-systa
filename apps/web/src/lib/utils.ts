import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Ensina ao merge os raios próprios de globals.css, para `rounded-lg rounded-card` não somar. */
const twMerge = extendTailwindMerge({
  extend: { theme: { borderRadius: ['control', 'card', 'dialog', 'pill'] } },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const UNIDADES = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Tamanho em até uma casa decimal, no formato brasileiro: "1,5 GB". */
export function formatBytes(bytes: number): string {
  let valor = bytes;
  let unidade = 0;
  while (valor >= 1024 && unidade < UNIDADES.length - 1) {
    valor /= 1024;
    unidade += 1;
  }
  return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${UNIDADES[unidade]}`;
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
