'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { PRODUCT_NAME } from '@ged/types';
import { buildLogoUrl, type LogoScope } from '@/lib/appearance';
import { tokenVar } from '@/lib/theme-style';
import { cn } from '@/lib/utils';
import type { LogoBackground } from '@/types';
import { usePublicPortalAppearance, usePublicSystemAppearance } from '@/hooks/use-public-appearance';
import { BrandMark, hasBrandLockup } from './brand-mark';

interface LogoProps {
  readonly scope: LogoScope;
  readonly variant?: 'mark' | 'mark+wordmark';
  /** Sobre a barra lateral: o nome usa o texto dela, legível com qualquer Paleta. */
  readonly onSidebar?: boolean;
  readonly className?: string;
}

/**
 * Logos enviados a mostrar. Com os dois, ambos vão no HTML e o CSS mostra o do fundo, como na
 * marca padrão (`BrandMark`): sem piscar na hidratação, e certo em trechos de Tema fixo.
 */
const ONE_FOR_BOTH = [{ background: undefined, visibility: 'block' }] as const;
const ONE_PER_BACKGROUND = [
  { background: 'light', visibility: 'on-light-only' },
  { background: 'dark', visibility: 'on-dark-only' },
] as const satisfies readonly { readonly background: LogoBackground; readonly visibility: string }[];

/**
 * Logo compartilhado do sistema/portal — usa o logo customizado (upload do admin) quando
 * configurado, com fallback para a marca da Systa (`lib/brand-files.ts`). `scope` decide de qual
 * config (sistema ou portal — independentes) ler `hasLogo`/`logoVersion`.
 */
export function Logo({ scope, variant = 'mark+wordmark', onSidebar = false, className }: LogoProps) {
  const systemQuery = usePublicSystemAppearance(scope === 'system');
  const portalQuery = usePublicPortalAppearance(scope === 'portal');
  const { data } = scope === 'system' ? systemQuery : portalQuery;

  const logoVersion = data?.logoVersion ?? 0;
  // O banco pode dizer que há logo enquanto o binário não está disponível (arquivo
  // perdido, storage fora do ar). Sem este fallback a UI mostra um <img> quebrado e a
  // marca embutida nunca aparece -- que era o sintoma de "o logo não funciona".
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logoVersion, scope]);

  const hasLogo = (data?.hasLogo ?? false) && !failed;
  const logos = data?.hasLightLogo && data.hasDarkLogo ? ONE_PER_BACKGROUND : ONE_FOR_BOTH;

  // O fallback para a marca padrão é visualmente indistinguível de "sem logo" — sem
  // este aviso uma falha (ex.: CORP bloqueando a imagem) volta a ser invisível.
  const handleLogoError = (logoUrl: string) => {
    console.warn(`[Logo] Falha ao carregar o logo (${scope}) em ${logoUrl}; usando a marca padrão.`);
    setFailed(true);
  };

  const showLockup = !hasLogo && variant === 'mark+wordmark' && hasBrandLockup();

  return (
    // Logo largo e nome que não cabem lado a lado ficam um sobre o outro.
    <span
      data-logo
      className={cn('inline-flex max-w-full items-center gap-x-2.5', hasLogo && 'flex-wrap gap-y-0.5', className)}
    >
      {hasLogo ? (
        logos.map(({ background, visibility }) => {
          const logoUrl = buildLogoUrl(scope, logoVersion, background);
          return (
            <span key={visibility} className={visibility}>
              <Image
                src={logoUrl}
                alt={PRODUCT_NAME}
                // Só o espaço reservado até a imagem chegar: a proporção de verdade é a dela.
                width={32}
                height={32}
                className={cn('h-8 w-auto object-contain', variant === 'mark' ? 'max-w-14' : 'max-w-40')}
                // `unoptimized` é obrigatório aqui, não uma otimização: buildLogoUrl usa
                // NEXT_PUBLIC_API_URL (http://localhost:3333), que só faz sentido para o
                // BROWSER. O otimizador de imagem do Next roda no servidor -- dentro do
                // container `web`, em Docker -- onde localhost:3333 não tem nada escutando
                // (a API responde em http://api:3333). Sem isto o logo simplesmente não
                // carrega em Docker. Servir direto também não custa nada: é uma imagem pequena.
                unoptimized
                onError={() => handleLogoError(logoUrl)}
              />
            </span>
          );
        })
      ) : (
        <BrandMark kind={showLockup ? 'lockup' : 'mark'} />
      )}

      {variant === 'mark+wordmark' && !showLockup && (
        <span
          className="whitespace-nowrap font-heading text-lg leading-6 font-bold tracking-tight"
          style={{ color: tokenVar(onSidebar ? 'sidebar-foreground' : 'primary') }}
        >
          {PRODUCT_NAME}
        </span>
      )}
    </span>
  );
}
