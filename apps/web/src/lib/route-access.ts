import { ROLE, type PermissaoDaEmpresa } from '@ged/types';

/** O que a sessão diz de quem está usando, para decidir quais telas a pessoa abre. */
export interface QuemAbre {
  readonly role?: string;
  readonly permissoesDaEmpresa?: readonly string[];
  readonly departamentoAtivo?: { readonly id: string } | null;
}

/**
 * A permissão da empresa que abre cada tela de Configurações; com várias, basta uma. O menu e o
 * middleware leem daqui, e a API confere a mesma permissão em cada pedido (`@ExigePermissao`).
 */
const TELAS: ReadonlyArray<readonly [string, readonly PermissaoDaEmpresa[]]> = [
  ['/admin/tipos-documentais', ['GERENCIAR_ENDERECAMENTO_TIPOS']],
  ['/admin/enderecamento', ['GERENCIAR_ENDERECAMENTO_TIPOS']],
  ['/admin/departamentos', ['GERENCIAR_DEPARTAMENTOS']],
  ['/admin/users', ['GERENCIAR_USUARIOS_PERFIS']],
  ['/admin/perfis', ['GERENCIAR_USUARIOS_PERFIS']],
  ['/admin/aparencia', ['EDITAR_CONFIGURACOES']],
  ['/admin/empresa', ['EDITAR_CONFIGURACOES', 'TROCAR_MODO_USO']],
  ['/admin/audit-logs', ['CONSULTAR_AUDITORIA']],
  // Também abrem para quem só consulta o Acervo (ver `podeAbrirRota`).
  ['/documents/classificacao', ['GERENCIAR_CLASSIFICACAO']],
  ['/documents/temporalidade', ['GERENCIAR_CLASSIFICACAO']],
];

const sob = (prefixo: string, pathname: string): boolean =>
  pathname === prefixo || pathname.startsWith(`${prefixo}/`);

export function temPermissaoDaEmpresa(
  { role, permissoesDaEmpresa = [] }: QuemAbre,
  codigo: PermissaoDaEmpresa,
): boolean {
  return role === ROLE.SUPER_ADMIN || permissoesDaEmpresa.includes(codigo);
}

/** Todo perfil do departamento deixa visualizar o Acervo dele: basta estar em um. */
const abreAcervo = ({ departamentoAtivo }: QuemAbre): boolean => departamentoAtivo != null;

export function podeAbrirRota(pathname: string, quem: QuemAbre): boolean {
  if (quem.role === ROLE.SUPER_ADMIN) return true;
  const [, servem = []] = TELAS.find(([prefixo]) => sob(prefixo, pathname)) ?? [];
  if (servem.some((codigo) => temPermissaoDaEmpresa(quem, codigo))) return true;
  if (sob('/documents', pathname)) return abreAcervo(quem);
  // Tela administrativa sem regra acima é da Systa: logs e assinatura.
  return !sob('/admin', pathname) && !sob('/configuracoes/assinatura', pathname);
}

/** Abre ao menos uma tela de Configurações por uma permissão da empresa? */
export function abreConfiguracoes(quem: QuemAbre): boolean {
  return TELAS.some(([, servem]) => servem.some((codigo) => temPermissaoDaEmpresa(quem, codigo)));
}
