import { z } from 'zod';
import { TIPO_DE_ACESSO, TIPO_DE_ACESSO_ROTULO, type DepartamentoAdicionalDto } from '@ged/types';

/** Num formulário, cada departamento adicional leva o nome: um desativado não está entre as opções. */
export const departamentosAdicionaisSchema = z.array(
  z.object({ departamentoId: z.string(), nome: z.string(), tipo: z.nativeEnum(TIPO_DE_ACESSO) }),
);

/** Como a API os recebe, sem o nome. */
export const adicionaisParaEnviar = (adicionais: readonly DepartamentoAdicionalDto[]) =>
  adicionais.map(({ departamentoId, tipo }) => ({ departamentoId, tipo }));

/** "Financeiro: Leitura, Jurídico: Edição" */
export const adicionaisPorExtenso = (adicionais: readonly DepartamentoAdicionalDto[]): string =>
  adicionais.map(({ nome, tipo }) => `${nome}: ${TIPO_DE_ACESSO_ROTULO[tipo]}`).join(', ');
