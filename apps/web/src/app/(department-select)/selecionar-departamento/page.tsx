import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { canWorkWithoutDepartment, findActiveDepartment } from '@/lib/active-department';
import { auth } from '@/lib/auth';
import { DepartmentSelectorClient } from './_components/department-selector-client';

export const metadata: Metadata = {
  title: 'Selecionar Departamento',
};

export default async function SelecionarDepartamentoPage() {
  const session = await auth();

  if (!session) {
    redirect('/login');
  }

  // Com um departamento só não há o que escolher: a sessão já entrou nele.
  const departamentos = session.user.departamentos ?? [];
  if (departamentos.length === 1 && findActiveDepartment(session.user)) {
    redirect('/');
  }

  return (
    <DepartmentSelectorClient
      departamentos={departamentos}
      canOpenSettings={canWorkWithoutDepartment(session.user)}
      name={session.user.name ?? ''}
    />
  );
}
