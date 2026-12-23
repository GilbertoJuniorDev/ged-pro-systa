'use client';

import { useRef } from 'react';
import { useToasterHome } from '@/components/ui/layers';

/** Traz os avisos (toasts) para dentro do Portal, onde valem o Tema claro e a Paleta dele. */
export function PortalToasts() {
  const ref = useRef<HTMLDivElement>(null);
  useToasterHome(ref);
  return <div ref={ref} />;
}
