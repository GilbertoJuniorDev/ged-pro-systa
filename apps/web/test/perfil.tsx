import type { ReactNode } from 'react';
import { PERMISSOES_DO_DEPARTAMENTO, type DepartamentoDoUsuarioDto, type MeResponseDto, type PermissaoDoDepartamento } from '@ged/types';
import { PerfilContext } from '@/hooks/use-perfil';

type Departamento = Pick<DepartamentoDoUsuarioDto, 'id' | 'nome'> & Partial<DepartamentoDoUsuarioDto>;

/** Tudo o que se pode em um departamento, menos "Acessar sigilosos", que nenhum perfil pronto dá. */
export const TUDO_NO_DEPARTAMENTO: readonly PermissaoDoDepartamento[] = PERMISSOES_DO_DEPARTAMENTO.filter(
  (codigo) => codigo !== 'ACESSAR_SIGILOSOS',
);

/** `GET /auth/me` de quem tem estes departamentos. Sem dizer as permissões, pode tudo neles. */
export function perfilCom(
  departamentos: readonly Departamento[],
  resto: Partial<Omit<MeResponseDto, 'departamentos'>> = {},
): MeResponseDto {
  return {
    sub: 'u1',
    email: 'ana@ged.local',
    superAdmin: false,
    permissoesDaEmpresa: [],
    veDepartamentoInativo: false,
    modoUso: 'GED',
    ...resto,
    departamentos: departamentos.map((departamento) => ({
      sigla: departamento.nome.slice(0, 3).toUpperCase(),
      icone: null,
      cor: null,
      perfil: { id: 'gestor', nome: 'Gestor documental' },
      permissoes: TUDO_NO_DEPARTAMENTO,
      ...departamento,
    })),
  };
}

/** No lugar do `PerfilProvider`, para telas em que o perfil não muda durante o teste. */
export function ComPerfil({ perfil, children }: { readonly perfil: MeResponseDto; readonly children: ReactNode }) {
  return (
    <PerfilContext.Provider value={{ perfil, falhou: false, tentarDeNovo: () => undefined }}>
      {children}
    </PerfilContext.Provider>
  );
}

/** Opção do `render`: a tela, e as releituras dela, com este perfil. */
export const comPerfil = (perfil: MeResponseDto) => ({
  wrapper: ({ children }: { readonly children: ReactNode }) => <ComPerfil perfil={perfil}>{children}</ComPerfil>,
});
