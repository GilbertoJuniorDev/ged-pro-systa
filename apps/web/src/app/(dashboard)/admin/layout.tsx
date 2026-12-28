import { redirect } from 'next/navigation';
import { auth } from '../../../lib/auth';
import { abreConfiguracoes } from '../../../lib/route-access';

interface AdminLayoutProps {
  readonly children: React.ReactNode;
}

export default async function AdminLayout({ children }: AdminLayoutProps) {
  const session = await auth();

  // Qual tela cada pessoa abre, o middleware já decidiu.
  if (!session?.user || !abreConfiguracoes(session.user)) {
    redirect('/');
  }

  return <>{children}</>;
}
