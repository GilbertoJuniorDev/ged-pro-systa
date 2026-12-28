import type { Metadata } from 'next';
import type { Session } from 'next-auth';
import { redirect } from 'next/navigation';
import { ROLE } from '@ged/types';
import { canWorkWithoutDepartment, findActiveDepartment } from '@/lib/active-department';
import { auth } from '@/lib/auth';
import { fetchDepartmentDetails } from '@/lib/department-details';
import { PROFILE_TIMEOUT_MS } from '@/lib/session-profile';
import { DepartmentSelectorClient, type SemDepartamento } from './_components/department-selector-client';

export const metadata: Metadata = {
  title: 'Selecionar Departamento',
};

/** Os Administradores recebem todos os departamentos ativos: sem nenhum, é porque não há. */
function semDepartamentoDe(user: Session['user']): SemDepartamento {
  if (!canWorkWithoutDepartment(user)) return 'PEDIR_ACESSO';
  const recebeTodos = user.role === ROLE.ADMIN || user.role === ROLE.SUPER_ADMIN;
  return recebeTodos ? 'NENHUM_NO_SISTEMA' : 'SO_CONFIGURACOES';
}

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

  // Quem pode entrar onde é a sessão que diz; daqui vêm só sigla, ícone e cor. Sem eles, a pessoa
  // ainda escolhe pelo nome.
  const detalhes =
    departamentos.length === 0
      ? []
      : await fetchDepartmentDetails(
          session.user.accessToken,
          AbortSignal.timeout(PROFILE_TIMEOUT_MS),
        ).catch(() => []);
  const porId = new Map(detalhes.map((detalhe) => [detalhe.id, detalhe]));

  return (
    <DepartmentSelectorClient
      departamentos={departamentos.map((departamento) => ({ ...porId.get(departamento.id), ...departamento }))}
      semDepartamento={semDepartamentoDe(session.user)}
      name={session.user.name ?? ''}
    />
  );
}
