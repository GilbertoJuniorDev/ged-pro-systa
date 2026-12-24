'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { LeavePageGuard } from '@/components/ui/leave-page-guard';

const DirtyFormsContext = createContext<(delta: 1 | -1) => void>(() => undefined);

/** Vários formulários na mesma tela, com um só aviso ao sair enquanto algum tiver dados digitados. */
export function DirtyForms({ children }: { readonly children: ReactNode }) {
  const [dirtyCount, setDirtyCount] = useState(0);
  const [report] = useState(() => (delta: 1 | -1) => setDirtyCount((count) => count + delta));

  return (
    <DirtyFormsContext.Provider value={report}>
      <LeavePageGuard active={dirtyCount > 0} />
      {children}
    </DirtyFormsContext.Provider>
  );
}

/** Declara, dentro de `DirtyForms`, que este formulário tem (ou não) dados digitados. */
export function useDirtyForm(isDirty: boolean): void {
  const report = useContext(DirtyFormsContext);
  useEffect(() => {
    if (!isDirty) return;
    report(1);
    return () => report(-1);
  }, [isDirty, report]);
}
