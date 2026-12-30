import type { Department } from '@ged/database';
import {
  TIPO_DE_ACESSO,
  TIPO_DE_ACESSO_ROTULO,
  type CodigoPermissao,
  type DepartamentoAdicionalDto,
  type DepartamentoAdicionalInput,
  type TipoDeAcesso,
} from '@ged/types';
import { estaInativo, temNoDepartamento, type Acesso } from './acesso';

/** Um departamento com que o dono compartilhou o item, e o que ele pode ali. */
export interface AdicionalNoAcesso {
  readonly departamentoId: string;
  readonly tipo: TipoDeAcesso;
}

/** O que uma ação exige: a permissão, e se a de um departamento adicional também serve. */
export interface Exigencia {
  readonly permissao: CodigoPermissao;
  readonly noAdicional: 'SEMPRE' | 'COM_EDICAO' | 'NUNCA';
}

/**
 * Os adicionais que contam para esta ação. O que só vê e baixa vale como sempre; o resto não vale no que um
 * departamento inativo guarda (nulo), e um adicional inativo não dá nada além de ver e baixar.
 */
export function adicionaisQueValem(
  acesso: Acesso,
  { noAdicional }: Exigencia,
  dono: string | null,
  adicionais: readonly AdicionalNoAcesso[],
): readonly AdicionalNoAcesso[] | null {
  if (noAdicional === 'SEMPRE') return adicionais;
  if (estaInativo(acesso, dono)) return null;
  return adicionais.filter(({ departamentoId }) => !estaInativo(acesso, departamentoId));
}

/** A permissão no departamento dono ou em um adicional: quem chega por mais de um soma as de todos. */
export function temNoDonoOuAdicional(
  acesso: Acesso,
  { permissao, noAdicional }: Exigencia,
  dono: string | null,
  adicionais: readonly AdicionalNoAcesso[],
): boolean {
  if (dono !== null && temNoDepartamento(acesso, permissao, dono)) return true;
  if (noAdicional === 'NUNCA') return false;
  return adicionais.some(
    ({ departamentoId, tipo }) =>
      (noAdicional === 'SEMPRE' || tipo === TIPO_DE_ACESSO.EDICAO) &&
      temNoDepartamento(acesso, permissao, departamentoId),
  );
}

interface AdicionalGravado extends AdicionalNoAcesso {
  readonly departamento: Pick<Department, 'nome'>;
}

/** Os departamentos adicionais gravados, por nome. */
export function adicionaisPorNome(gravados: readonly AdicionalGravado[]): DepartamentoAdicionalDto[] {
  return gravados
    .map(({ departamentoId, tipo, departamento }) => ({ departamentoId, nome: departamento.nome, tipo }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Os departamentos adicionais que um pedido deixa no item, sem repetir e sem o dono. Sem tipo informado, o
 * que já está liberado fica como está, e um novo entra em Leitura.
 */
export function adicionaisPedidos(
  pedidos: readonly DepartamentoAdicionalInput[],
  dono: string | null,
  atuais: readonly AdicionalNoAcesso[],
): AdicionalNoAcesso[] {
  const tipos = new Map<string, TipoDeAcesso>();
  for (const { departamentoId, tipo } of pedidos) {
    const id = departamentoId.toLowerCase();
    const atual = atuais.find((adicional) => adicional.departamentoId === id)?.tipo;
    if (id !== dono?.toLowerCase()) tipos.set(id, tipo ?? atual ?? TIPO_DE_ACESSO.LEITURA);
  }
  return [...tipos].map(([departamentoId, tipo]) => ({ departamentoId, tipo }));
}

/** Os departamentos que passam a ver o item, ou a editá-lo, sem que antes pudessem. */
export function queEntram(pedidos: readonly AdicionalNoAcesso[], atuais: readonly AdicionalNoAcesso[]): string[] {
  return pedidos
    .filter(
      ({ departamentoId, tipo }) =>
        !atuais.some(
          (atual) => atual.departamentoId === departamentoId && (atual.tipo === tipo || atual.tipo === TIPO_DE_ACESSO.EDICAO),
        ),
    )
    .map(({ departamentoId }) => departamentoId);
}

/** Entre os que entram, há algum inativo? */
export function entraEmInativo(
  acesso: Acesso,
  pedidos: readonly DepartamentoAdicionalInput[],
  atuais: readonly AdicionalNoAcesso[],
): boolean {
  return queEntram(adicionaisPedidos(pedidos, null, atuais), atuais).some((id) => estaInativo(acesso, id));
}

/** Os mesmos departamentos, cada um com o mesmo tipo. */
export function mesmosAdicionais(a: readonly AdicionalNoAcesso[], b: readonly AdicionalNoAcesso[]): boolean {
  return (
    a.length === b.length &&
    a.every((um) => b.some((outro) => outro.departamentoId === um.departamentoId && outro.tipo === um.tipo))
  );
}

/** Como ficam na Auditoria: "Recursos Humanos: Leitura". */
export const adicionaisNaAuditoria = (adicionais: readonly DepartamentoAdicionalDto[]): string[] =>
  adicionais.map(({ nome, tipo }) => `${nome}: ${TIPO_DE_ACESSO_ROTULO[tipo]}`);
