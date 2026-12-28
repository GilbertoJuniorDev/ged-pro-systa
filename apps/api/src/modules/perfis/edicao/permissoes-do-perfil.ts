import { BadRequestException } from '@nestjs/common';
import { ESCOPO, PERMISSOES, type CodigoPermissao, type Escopo, type ModoUso } from '@ged/types';

interface Pedido {
  readonly escopo: Escopo;
  readonly modoUso: ModoUso;
  /** As que o perfil já tem; vazia em um novo. */
  readonly atuais: readonly CodigoPermissao[];
  readonly pedidas: readonly CodigoPermissao[];
}

/**
 * Como o perfil fica, na ordem da matriz. Visualizar está em todo perfil do departamento. O que o Modo
 * de uso não mostra continua como estava, seja qual for o pedido: ninguém muda o que não vê.
 */
export function permissoesDoPerfil({ escopo, modoUso, atuais, pedidas }: Pedido): CodigoPermissao[] {
  const doEscopo = PERMISSOES.filter((permissao) => permissao.escopo === escopo);
  if (!pedidas.every((codigo) => doEscopo.some((permissao) => permissao.codigo === codigo))) {
    throw new BadRequestException(
      escopo === ESCOPO.EMPRESA
        ? 'Um perfil da empresa só recebe permissões da empresa'
        : 'Um perfil do departamento só recebe permissões do departamento',
    );
  }
  return doEscopo
    .filter(({ codigo, modos }) => codigo === 'VISUALIZAR' || (modos.includes(modoUso) ? pedidas : atuais).includes(codigo))
    .map(({ codigo }) => codigo);
}
