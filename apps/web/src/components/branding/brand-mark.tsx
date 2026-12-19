import Image from 'next/image';
import { PRODUCT_NAME } from '@ged/types';
import { BRAND_FILES, type BrandImage } from '@/lib/brand-files';

interface BrandImageFileProps {
  readonly file: BrandImage;
  readonly alt: string;
  /** Utility que mostra a versão só no fundo dela (globals.css). */
  readonly visibility: 'on-light-only' | 'on-dark-only';
}

function BrandImageFile({ file, alt, visibility }: BrandImageFileProps) {
  return (
    <Image
      src={file.src}
      alt={alt}
      width={file.width}
      height={file.height}
      className={`h-8 w-auto max-w-none shrink-0 ${visibility}`}
      unoptimized
    />
  );
}

/** A marca padrão tem o logotipo completo nas duas versões de fundo? */
export function hasBrandLockup(): boolean {
  return BRAND_FILES.light.lockup !== null && BRAND_FILES.dark.lockup !== null;
}

/**
 * Marca padrão nas versões para fundo claro e escuro. As duas vão no HTML e o CSS mostra a do
 * ancestral `.light`/`.dark` mais próximo: sem piscar na hidratação, e certa em trechos de
 * Tema fixo.
 */
export function BrandMark({ kind }: { readonly kind: 'mark' | 'lockup' }) {
  const { light, dark } = BRAND_FILES;
  // O símbolo é decorativo: o nome em texto vem ao lado.
  const alt = kind === 'lockup' ? PRODUCT_NAME : '';

  return (
    <>
      <BrandImageFile file={light[kind] ?? light.mark} alt={alt} visibility="on-light-only" />
      <BrandImageFile file={dark[kind] ?? dark.mark} alt={alt} visibility="on-dark-only" />
    </>
  );
}
