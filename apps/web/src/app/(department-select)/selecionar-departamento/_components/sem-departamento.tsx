import { FolderX } from 'lucide-react';

/** O que dizer, e o que oferecer, a quem não tem departamento onde entrar. */
export const SEM_DEPARTAMENTO = {
  NENHUM_NO_SISTEMA: {
    texto:
      'O sistema ainda não tem departamentos ativos. Cadastre ou reative um em Configurações para começar a trabalhar.',
    configuracoes: '/admin/departamentos',
  },
  SO_CONFIGURACOES: {
    texto:
      'Você não tem perfil em nenhum departamento ativo. Para trabalhar com documentos, peça acesso a um administrador. As Configurações que cabem a você continuam abertas.',
    configuracoes: '/configuracoes',
  },
  PEDIR_ACESSO: {
    texto: 'Você não está vinculado a nenhum departamento ativo. Peça acesso a um administrador.',
    configuracoes: null,
  },
} as const;

export type SemDepartamento = keyof typeof SEM_DEPARTAMENTO;

/** No lugar dos cartões, por que não há nenhum. */
export function SemDepartamentoAviso({ motivo }: { readonly motivo: SemDepartamento }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border bg-surface/50 px-6 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-background text-muted-foreground">
        <FolderX className="h-7 w-7" />
      </span>
      <div>
        <h2 className="text-lg font-semibold text-foreground">
          Nenhum departamento disponível
        </h2>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {SEM_DEPARTAMENTO[motivo].texto}
        </p>
      </div>
    </div>
  );
}
