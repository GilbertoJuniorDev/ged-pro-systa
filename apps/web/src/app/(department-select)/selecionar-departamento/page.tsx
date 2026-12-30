import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { MeResponseDto } from '@ged/types';
import { auth } from '@/lib/auth';
import { fetchPerfil, PERFIL_TIMEOUT_MS } from '@/lib/perfil';
import { abreConfiguracoes, temPermissaoDaEmpresa } from '@/lib/route-access';
import { DepartmentSelectorClient, type SemDepartamento } from './_components/department-selector-client';

export const metadata: Metadata = {
  title: 'Selecionar Departamento',
};

/** Quem acessa todos e não tem nenhum: é porque não há. */
function semDepartamentoDe(perfil: MeResponseDto): SemDepartamento {
  if (!abreConfiguracoes(perfil)) return 'PEDIR_ACESSO';
  const cadastra =
    temPermissaoDaEmpresa(perfil, 'ACESSAR_TODOS_DEPARTAMENTOS') &&
    temPermissaoDaEmpresa(perfil, 'GERENCIAR_DEPARTAMENTOS');
  return cadastra ? 'NENHUM_NO_SISTEMA' : 'SO_CONFIGURACOES';
}

export default async function SelecionarDepartamentoPage() {
  const session = await auth();

  if (!session) {
    redirect('/login');
  }

  const perfil = await fetchPerfil(session.user.accessToken, AbortSignal.timeout(PERFIL_TIMEOUT_MS)).catch(() => null);

  // Com um departamento só não há o que escolher: a sessão já entrou nele.
  if (perfil?.departamentos.length === 1 && session.user.departamentoAtivo) {
    redirect('/');
  }

  const { departamentoPerdido } = session.user;
  const voltou = perfil?.departamentos.some(({ id }) => id === departamentoPerdido?.id);

  return (
    <DepartmentSelectorClient
      departamentos={
        perfil?.departamentos.map(({ id, nome, sigla, icone, cor, perfil: doDepartamento }) => ({
          id,
          nome,
          sigla,
          icone,
          cor,
          perfil: doDepartamento?.nome ?? null,
        })) ?? null
      }
      semDepartamento={perfil ? semDepartamentoDe(perfil) : 'PEDIR_ACESSO'}
      perdido={voltou ? undefined : departamentoPerdido?.nome}
      name={session.user.name ?? ''}
    />
  );
}
