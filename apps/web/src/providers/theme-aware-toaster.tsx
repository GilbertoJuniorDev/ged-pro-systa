'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import { Toaster } from 'sonner';
import { getToasterHost } from '@/components/ui/layers';

export function ThemeAwareToaster() {
  const { resolvedTheme } = useTheme();
  const toasterTheme = resolvedTheme === 'dark' ? 'dark' : 'light';
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(getToasterHost()), []);

  if (!host) return null;
  return createPortal(<Toaster theme={toasterTheme} richColors position="top-right" />, host);
}
