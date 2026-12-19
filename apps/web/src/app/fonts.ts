import { Plus_Jakarta_Sans, Sora } from 'next/font/google';

/**
 * Fontes do sistema: ponto único de troca. As variáveis alimentam `--font-sans` (textos) e
 * `--font-heading` (títulos) em globals.css; trocar a família = trocar o import.
 *
 * O next/font serve os arquivos do próprio app e ajusta as medidas da fonte reserva, então a
 * página não muda de tamanho quando a fonte termina de carregar.
 */
const fontSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-ged-sans',
});

const fontHeading = Sora({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-ged-heading',
});

/** Classes do `<html>` que declaram as variáveis das fontes. */
export const fontVariables = `${fontSans.variable} ${fontHeading.variable}`;
