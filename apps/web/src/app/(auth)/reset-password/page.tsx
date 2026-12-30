import type { Metadata } from 'next';
import { AuthShell } from '../_components/auth-shell';
import { BrandPanel } from '../_components/brand-panel';
import { ResetPasswordForm } from './_components/reset-password-form';

export const metadata: Metadata = {
  title: 'Redefinir senha',
};

export default function ResetPasswordPage() {
  return (
    <AuthShell
      panel={
        <BrandPanel
          title="Uma nova senha, os mesmos documentos"
          description="Crie uma senha forte para proteger o acesso aos documentos da sua empresa."
        />
      }
    >
      <ResetPasswordForm />
    </AuthShell>
  );
}
