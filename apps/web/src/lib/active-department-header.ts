import { CABECALHO_DEPARTAMENTO_ATIVO } from '@ged/types';

/**
 * O Departamento ativo que cada pedido à API leva: num Documento sem departamento, vale o perfil do
 * autor nele. Só o `PerfilProvider` o informa, no navegador; no servidor, que atende várias pessoas,
 * este módulo é outro e nada é enviado.
 */
let activeDepartmentId: string | undefined;

export function setActiveDepartmentId(id: string | undefined): void {
  activeDepartmentId = id;
}

export const activeDepartmentHeader = (): Readonly<Record<string, string>> =>
  activeDepartmentId === undefined ? {} : { [CABECALHO_DEPARTAMENTO_ATIVO]: activeDepartmentId };
