'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import { Toaster } from 'sonner';
import { getToasterHost } from '@/components/ui/layers';
import { tokenVar, type SemanticTokenVars } from '@/lib/theme-style';

// As cores de fábrica do sonner não atingem 4.5:1. Os tokens são lidos onde o aviso está no
// DOM: dentro de uma janela do Portal, valem os do Portal.
const CORES: CSSProperties & SemanticTokenVars = {
  '--normal-bg': tokenVar('surface-elevated'),
  '--normal-border': tokenVar('border'),
  '--normal-text': tokenVar('foreground'),
  ...coresDe('success', 'success'),
  ...coresDe('info', 'info'),
  ...coresDe('warning', 'warning'),
  ...coresDe('error', 'danger'),
};

function coresDe(tipo: string, token: 'success' | 'info' | 'warning' | 'danger'): SemanticTokenVars {
  return {
    [`--${tipo}-bg`]: tokenVar('surface-elevated'),
    [`--${tipo}-border`]: tokenVar(token),
    [`--${tipo}-text`]: tokenVar(token),
  };
}

export function ThemeAwareToaster() {
  const { resolvedTheme } = useTheme();
  const toasterTheme = resolvedTheme === 'dark' ? 'dark' : 'light';
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(getToasterHost()), []);

  if (!host) return null;
  return createPortal(
    <Toaster theme={toasterTheme} richColors position="top-right" style={CORES} />,
    host,
  );
}
