/**
 * Arquivos da marca padrão (ADR 0004): único lugar que conhece os nomes em `public/brand`.
 * O Logo enviado pelo assinante não passa por aqui e prevalece sobre estes.
 *
 * Quando a Systa enviar os SVGs oficiais:
 * 1. copie-os para `public/brand` (só .png, .svg ou .webp, sem subpasta: é o que o
 *    `middleware.ts` serve sem login);
 * 2. aponte-os abaixo. Com `lockup` preenchido, `<Logo>` troca o isotipo e o nome em texto
 *    pelo logotipo completo. Nenhuma tela muda.
 */
export interface BrandImage {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

interface BrandVersion {
  /** Só o símbolo. */
  readonly mark: BrandImage;
  /** Logotipo completo, com o nome. `null`: isotipo com o nome em texto. */
  readonly lockup: BrandImage | null;
}

/** Versão da marca por fundo: `light` para fundo claro, `dark` para fundo escuro. */
export const BRAND_FILES: Readonly<Record<'light' | 'dark', BrandVersion>> = {
  light: { mark: { src: '/brand/isotipo.png', width: 256, height: 256 }, lockup: null },
  dark: { mark: { src: '/brand/isotipo-branco.png', width: 256, height: 256 }, lockup: null },
};

export const FAVICON_SRC = '/brand/isotipo.png';
