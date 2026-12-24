'use client';

import { useState } from 'react';
import { AuthShell } from '../../_components/auth-shell';
import { BrandPanel } from '../../_components/brand-panel';
import { LoginForm } from './login-form';
import { ModoUsoBadge } from './modo-uso-badge';
import { RecoveryForm } from './recovery-form';

type View = 'login' | 'recovery' | 'back-from-recovery';

export function LoginPageClient() {
  const [view, setView] = useState<View>('login');

  return (
    <AuthShell
      panel={
        <BrandPanel
          title="Gestão inteligente de documentos"
          description="Centralize, organize e encontre os documentos da sua empresa com segurança."
        >
          <ModoUsoBadge />
        </BrandPanel>
      }
    >
      <div key={view} className="animate-slide-up">
        {view === 'recovery' ? (
          <RecoveryForm onBack={() => setView('back-from-recovery')} />
        ) : (
          <LoginForm onForgotPassword={() => setView('recovery')} focusForgotPassword={view === 'back-from-recovery'} />
        )}
      </div>
      {/* Sem o painel da marca, o selo fica no cartão. */}
      <div className="mt-6 text-center text-muted-foreground lg:hidden">
        <ModoUsoBadge />
      </div>
    </AuthShell>
  );
}
