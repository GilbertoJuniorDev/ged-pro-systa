import type { ModoUso, PermissaoDoDepartamento } from '@ged/types';

export interface NavItem {
  readonly label: string;
  /** Ausente = cabeçalho de grupo: a linha só expande/recolhe os filhos. */
  readonly href?: string;
  readonly iconPaths: readonly string[];
  /** Texto do cartão na página de entrada de Configurações. */
  readonly description?: string;
  /** Nome e descrição próprios do modo RED, para a mesma tela. */
  readonly noRed?: Pick<NavItem, 'label' | 'description'>;
  readonly children?: readonly NavItem[];
  /** Abre em nova aba, com a indicação de link externo. */
  readonly opensNewTab?: boolean;

  // Quem vê. O item só aparece para quem abre o endereço (`podeAbrirRota`, a regra do middleware).
  // As condições abaixo repetem as que a própria página aplica. Ausente = sem essa condição.
  /** Modos de uso em que o item aparece (ver `useModoUso`). */
  readonly requiredModo?: ModoUso | readonly ModoUso[];
  /** Permissão exigida no Departamento ativo (ver `usePermissions().temNoDepartamento`); com várias, basta uma. */
  readonly requiredPermission?: PermissaoDoDepartamento | readonly PermissaoDoDepartamento[];
}

export const SETTINGS_HREF = '/configuracoes';

/**
 * Definição única do menu: barra completa, barra de ícones, gaveta e a página de entrada de
 * Configurações leem daqui (por `useNavSections`). Nome, ordem e regra de um item só mudam aqui.
 */

/** Trabalho diário. */
export const WORK_ITEMS: readonly NavItem[] = [
  {
    label: 'Dashboard',
    href: '/',
    iconPaths: [
      'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
    ],
  },
  {
    label: 'Acervo',
    href: '/documents',
    iconPaths: [
      'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    ],
  },
  {
    label: 'Arquivos',
    href: '/documents/arquivos',
    iconPaths: [
      'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01',
    ],
  },
  {
    label: 'Protocolo',
    href: '/documents/upload',
    requiredPermission: 'PROTOCOLAR',
    iconPaths: [
      'M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M12 12v9m0-9l-3 3m3-3l3 3',
    ],
  },
  {
    // Ciclo de vida arquivístico: não se aplica ao modo RED.
    label: 'Gestão documental',
    requiredModo: 'GED',
    iconPaths: [
      'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4',
    ],
    children: [
      {
        label: 'Classificar documentos',
        href: '/documents/classificar-documentos',
        requiredPermission: 'CLASSIFICAR',
        iconPaths: [
          'M7 7h.01M7 3h5a1.99 1.99 0 011.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z',
        ],
      },
      {
        label: 'Avaliação',
        href: '/documents/avaliacao',
        requiredPermission: 'TRANSFERIR_RECOLHER',
        iconPaths: [
          'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
        ],
      },
      {
        label: 'Transferências',
        href: '/documents/transferencias',
        requiredPermission: 'TRANSFERIR_RECOLHER',
        iconPaths: [
          'M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4',
        ],
      },
      {
        label: 'Recolhimento',
        href: '/documents/recolhimento',
        requiredPermission: 'TRANSFERIR_RECOLHER',
        iconPaths: ['M4 4h16v5H4zM6 9v10a1 1 0 001 1h10a1 1 0 001-1V9M12 11v6m0 0l-3-3m3 3l3-3'],
      },
      {
        label: 'Eliminação',
        href: '/documents/eliminacao',
        requiredPermission: ['MONTAR_ELIMINACAO', 'APROVAR_ELIMINACAO'],
        iconPaths: ['M9 12h6m-6 4h4M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM14 3v5h5'],
      },
      {
        label: 'Exclusões pendentes',
        href: '/documents/exclusoes-pendentes',
        requiredPermission: 'APROVAR_EXCLUSAO',
        iconPaths: [
          'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
        ],
      },
    ],
  },
  {
    label: 'Portal',
    href: '/portal',
    opensNewTab: true,
    iconPaths: [
      'M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-9a15 15 0 010 18m0-18a15 15 0 000 18M3.6 9h16.8M3.6 15h16.8',
    ],
  },
];

/** Configurações, na ordem do menu. Só o que cada pessoa já pode abrir aparece para ela. */
const SETTINGS_CHILDREN: readonly NavItem[] = [
  {
    label: 'Plano de Classificação',
    href: '/documents/classificacao',
    description: 'Classes usadas para organizar o Acervo.',
    noRed: { label: 'Categorias', description: 'Categorias opcionais para organizar o Acervo.' },
    iconPaths: [
      'M4 6h16M8 12h12M12 18h8M4 6v12h4',
    ],
  },
  {
    label: 'Tabela de Temporalidade',
    href: '/documents/temporalidade',
    description: 'Prazos de guarda e Destinação de cada Classe.',
    requiredModo: 'GED',
    iconPaths: [
      'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
    ],
  },
  {
    label: 'Tipos documentais',
    href: '/admin/tipos-documentais',
    description: 'Lista de tipos escolhidos ao Protocolar um documento.',
    iconPaths: [
      'M7 7h10M7 12h10M7 17h6M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z',
    ],
  },
  {
    label: 'Endereçamento',
    href: '/admin/enderecamento',
    description: 'Prédios, salas, estantes, prateleiras e caixas da guarda física.',
    iconPaths: [
      'M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z',
      'M15 11a3 3 0 11-6 0 3 3 0 016 0z',
    ],
  },
  {
    label: 'Departamentos',
    href: '/admin/departamentos',
    description: 'Setores da empresa e organização dos usuários por setor.',
    iconPaths: [
      'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01',
    ],
  },
  {
    label: 'Usuários',
    href: '/admin/users',
    description: 'Contas e perfis de cada pessoa.',
    iconPaths: [
      'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z',
    ],
  },
  {
    label: 'Perfis e permissões',
    href: '/admin/perfis',
    description: 'O que cada perfil pode fazer no sistema.',
    iconPaths: [
      'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2',
    ],
  },
  {
    label: 'Aparência',
    href: '/admin/aparencia',
    description: 'Cores, Logos e textos do Sistema e do Portal.',
    iconPaths: [
      'M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.5M7 17h.01',
    ],
  },
  {
    label: 'Empresa e modo de uso',
    href: '/admin/empresa',
    description: 'Dados da empresa e escolha entre RED e GED.',
    iconPaths: [
      'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0H5m14 0h2m-2 0V11m-7 10h-2m0 0V11m0 10H7m4-14h2m-2 4h2',
    ],
  },
  {
    label: 'Auditoria',
    href: '/admin/audit-logs',
    description: 'Registro das ações realizadas no sistema.',
    iconPaths: [
      'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
    ],
  },
  {
    label: 'Sobre',
    href: '/sobre',
    description: 'Versão e novidades do sistema.',
    iconPaths: [
      'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    ],
  },
  // No fim, o que é só do Super Admin.
  {
    label: 'Assinatura',
    href: '/admin/assinatura',
    description: 'Situação, valores e pagamentos da assinatura desta instância.',
    iconPaths: [
      'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z',
    ],
  },
  {
    label: 'Logs de erro',
    href: '/admin/logs',
    description: 'Erros técnicos registrados e o e-mail que recebe os alertas.',
    iconPaths: [
      'M12 9v2m0 4h.01M4.062 19h15.876a2 2 0 001.732-3l-7.937-13.5a2 2 0 00-3.464 0L2.33 16a2 2 0 001.732 3z',
    ],
  },
];

export const SYSTEM_ITEMS: readonly NavItem[] = [
  {
    label: 'Configurações',
    href: SETTINGS_HREF,
    iconPaths: [
      'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
      'M15 12a3 3 0 11-6 0 3 3 0 016 0z',
    ],
    children: SETTINGS_CHILDREN,
  },
];
