import {
  ESCOPO,
  PERMISSOES,
  type CodigoPermissao,
  type EdicaoDePerfisDto,
  type ModoUso,
  type PerfilDto,
} from '@ged/types';
import { z } from 'zod';
import { nomesDasPermissoes } from '../perfis-do-usuario/perfis-escolhidos';

const ehPermissao = (valor: unknown): valor is CodigoPermissao => PERMISSOES.some(({ codigo }) => codigo === valor);

export const perfilSchema = z.object({
  nome: z.string().trim().min(2, 'Informe ao menos 2 caracteres.').max(100, 'Use no máximo 100 caracteres.'),
  descricao: z.string().trim().max(255, 'Use no máximo 255 caracteres.'),
  /** Todas, inclusive as que o Modo de uso não mostra. */
  permissoes: z.array(z.custom<CodigoPermissao>(ehPermissao)),
});

export type PerfilFormData = z.infer<typeof perfilSchema>;

/** Sempre na ordem da matriz: desmarcar o que se marcou volta exatamente ao que era. */
export function alternar(permissoes: readonly CodigoPermissao[], codigo: CodigoPermissao): CodigoPermissao[] {
  const tinha = permissoes.includes(codigo);
  return PERMISSOES.map((permissao) => permissao.codigo).filter((outro) =>
    outro === codigo ? !tinha : permissoes.includes(outro),
  );
}

/** "3 pessoas têm este perfil", com o pronome que retoma quem o tem. */
export function quantasTem(pessoas: number): { readonly frase: string; readonly elas: string } {
  return pessoas === 1
    ? { frase: '1 pessoa tem este perfil', elas: 'ela' }
    : { frase: `${pessoas.toLocaleString('pt-BR')} pessoas têm este perfil`, elas: 'elas' };
}

/** Por que quem está conectado não altera nem remove o perfil, segundo a API. */
export function motivoParaNaoEditar(
  { id, escopo, permissoes }: PerfilDto,
  { impedimentos, permissoesQueFaltam }: EdicaoDePerfisDto,
  modoUso: ModoUso,
): string | undefined {
  switch (impedimentos[id]) {
    case 'SO_SUPER_ADMIN':
      return 'Só o Super Admin altera este perfil.';
    case 'PERFIL_PROPRIO':
      return 'Você tem este perfil. Peça a outra pessoa.';
    case 'FALTAM_PERMISSOES': {
      const faltam = permissoes.filter((codigo) => permissoesQueFaltam.includes(codigo));
      const onde = escopo === ESCOPO.DEPARTAMENTO ? ', em todos os departamentos,' : '';
      return `Você não tem${onde} ${nomesDasPermissoes(faltam, modoUso)}.`;
    }
    case undefined:
      return undefined;
  }
}

export function motivoParaNaoRemover({ pessoas }: PerfilDto): string | undefined {
  if (pessoas === 0) return undefined;
  const { frase, elas } = quantasTem(pessoas);
  return `${frase}. Dê outro a ${elas} antes.`;
}
