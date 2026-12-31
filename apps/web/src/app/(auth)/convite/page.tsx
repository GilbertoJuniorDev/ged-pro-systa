import type { Metadata } from 'next';
import { AuthShell } from '../_components/auth-shell';
import { BrandPanel } from '../_components/brand-panel';
import { AceitarConvite } from './_components/aceitar-convite';

export const metadata: Metadata = {
  title: 'Aceitar Convite',
  robots: { index: false },
};

export default function ConvitePage() {
  return (
    <AuthShell
      panel={
        <BrandPanel
          title="Seu acesso aos documentos da empresa"
          description="A sua senha é pessoal: ninguém mais a conhece."
        />
      }
    >
      <AceitarConvite />
    </AuthShell>
  );
}
