import { ForbiddenException } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Perfil, User, type Document } from '@ged/database';
import {
  PERMISSOES_DO_DEPARTAMENTO,
  type JwtPayload,
  type PermissaoDaEmpresa,
  type PermissaoDoDepartamento,
} from '@ged/types';
import { temNoDepartamento, type Acesso } from '@/modules/acesso/acesso';
import { podeNoDocumento } from '@/modules/acesso/acesso-ao-documento';
import type { ConsultaDeDocumentos } from '@/modules/documents/interfaces/document-repository.interface';
import { ContaAtualService } from '@/modules/acesso/conta-atual.service';
import { BancoFalso } from './banco.fakes';

/** Tudo o que um perfil de departamento pode ter, menos "Acessar sigilosos". */
const DO_DEPARTAMENTO = PERMISSOES_DO_DEPARTAMENTO.filter((codigo) => codigo !== 'ACESSAR_SIGILOSOS');

/** TODOS: quem tem "Acessar todos os departamentos". Uma lista: quem tem perfil só neles. */
type Alcance = readonly string[] | 'TODOS';

/** Em cada departamento da lista, tudo o que um perfil permite menos "Acessar sigilosos". */
export function acessoDoToken(
  { sub, superAdmin, departamentoAtivoId }: JwtPayload,
  alcance: Alcance = 'TODOS',
  permissoes: readonly PermissaoDoDepartamento[] = DO_DEPARTAMENTO,
): Acesso {
  return {
    usuarioId: sub,
    ativo: true,
    departamentoAtivoId,
    superAdmin,
    empresa:
      alcance === 'TODOS' && !superAdmin
        ? { id: 'administrador', nome: 'Administrador', permissoes: ['ACESSAR_TODOS_DEPARTAMENTOS'] }
        : null,
    departamentosInativos: new Set(),
    departamentos: new Map(
      (alcance === 'TODOS' ? [] : alcance).map((id) => [id, { id: 'gestor', nome: 'Gestor documental', permissoes }]),
    ),
  };
}

/**
 * Para testes que não tratam de quem é a pessoa: sem banco, cada `sub` tem o alcance dado aqui. Em produção tudo vem sempre do banco
 * (`acesso-por-perfil.integration.spec.ts` e `documentos-ver-e-baixar.integration.spec.ts`).
 */
export const contaDoTokenEm = (
  alcanceDe: (sub: string) => Alcance | 'SUPER_ADMIN',
  permissoes: (sub: string) => readonly PermissaoDoDepartamento[] | undefined = () => undefined,
) => {
  const acesso = (token: JwtPayload): Promise<Acesso> => {
    const alcance = alcanceDe(token.sub);
    return Promise.resolve(acessoDoToken(token, alcance === 'SUPER_ADMIN' ? 'TODOS' : alcance, permissoes(token.sub)));
  };
  return {
    provide: ContaAtualService,
    useValue: {
      resolver: (token: Omit<JwtPayload, 'superAdmin'>): Promise<JwtPayload> =>
        Promise.resolve({ ...token, superAdmin: alcanceDe(token.sub) === 'SUPER_ADMIN' }),
      acesso,
      // Aqui todo departamento está ativo.
      exigirDepartamento: async (departamentoId: string, token: JwtPayload): Promise<void> => {
        if (!temNoDepartamento(await acesso(token), 'VISUALIZAR', departamentoId)) {
          throw new ForbiddenException('Você não tem acesso a este departamento');
        }
      },
      perfil: () => Promise.resolve({ permissoesDaEmpresa: [], departamentos: [], veDepartamentoInativo: false }),
    },
  };
};

export const contaDoToken = contaDoTokenEm(() => 'TODOS');

/** Para repositórios falsos: o que a consulta devolve a quem pede, de um Documento sem liberações. */
export function alcancadoPela(
  { acesso }: ConsultaDeDocumentos,
  { nivelAcesso, departamentoId, criadoPor }: Pick<Document, 'nivelAcesso' | 'departamentoId' | 'criadoPor'>,
): boolean {
  return podeNoDocumento(acesso, 'VISUALIZAR', {
    nivelAcesso, departamentoId, criadoPor, departamentosAdicionais: [], pessoasLiberadas: [], exclusaoPedidaPor: null,
  });
}

/** O banco em que cada pessoa dos tokens de teste, pelo `sub`, tem estas permissões da empresa. */
export function bancoComPermissoes(
  pessoas: Readonly<Record<string, readonly PermissaoDaEmpresa[] | 'SUPER_ADMIN'>>,
) {
  const banco = new BancoFalso();
  for (const [id, permissoes] of Object.entries(pessoas)) {
    if (permissoes === 'SUPER_ADMIN') {
      banco.inserir(User, { id, role: 'SUPER_ADMIN', isActive: true, perfilEmpresaId: null });
      continue;
    }
    const perfil = banco.inserir(Perfil, { nome: 'Da empresa', escopo: 'EMPRESA', permissoes: [...permissoes] });
    banco.inserir(User, { id, role: 'VIEWER', isActive: true, perfilEmpresaId: perfil.id });
  }
  return { provide: getDataSourceToken(), useValue: banco.dataSource };
}
