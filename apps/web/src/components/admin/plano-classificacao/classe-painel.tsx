'use client';

import { useId, type ReactNode } from 'react';
import type { ClasseDto } from '@/types';
import { useDepartmentName } from '@/hooks/use-active-department';
import { useModoUso } from '@/hooks/use-modo-uso';
import { rotuloClasse } from '@/lib/classes';
import { Dialog } from '@/components/ui/dialog';
import { FORA_DO_ACESSO } from './classe-campos';
import { ClassePrazosAviso } from './classe-prazos-aviso';
import { ClasseSelos } from './classe-selos';
import { usePlanoVocabulario } from './plano-vocabulario';

/** Descontadas a Tarja e o título da página: o rodapé com Salvar cabe na tela já no topo. */
export const PAINEL =
  'rounded-card border border-border bg-surface md:sticky md:top-6 md:max-h-[max(22rem,calc(100dvh-12rem))] md:overflow-y-auto';

/** Painel ao lado da árvore, com a Classe no título. */
export function PainelDaClasse({ classe, children }: { readonly classe: ClasseDto; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={PAINEL}>
      <header className="px-6 pt-5">
        <h3 id={id} className="text-lg font-semibold wrap-anywhere text-foreground">
          {rotuloClasse(classe)}
        </h3>
        <div className="mt-1 empty:hidden">
          <ClasseSelos classe={classe} />
        </div>
      </header>
      {children}
    </section>
  );
}

interface LeituraProps {
  readonly classe: ClasseDto;
  readonly classes: readonly ClasseDto[];
  /** Painel ao lado; senão, janela em tela cheia. */
  readonly aoLado: boolean;
  readonly onClose: () => void;
}

/** Os dados da Classe para quem não pode editá-la. */
export function ClasseLeitura({ classe, classes, aoLado, onClose }: LeituraProps) {
  const t = usePlanoVocabulario();
  const { isGed } = useModoUso();
  const nomeDe = useDepartmentName();
  const mae = classes.find((c) => c.id === classe.classeMaeId);
  const dados = (
    <>
      <dl className="space-y-3 text-sm wrap-anywhere">
        <Campo nome="Descrição">{classe.descricao ?? '—'}</Campo>
        <Campo nome={t.mae}>{mae ? rotuloClasse(mae) : classe.classeMaeId ? FORA_DO_ACESSO : t.semMae}</Campo>
        <Campo nome="Restrita aos departamentos">
          {classe.departamentoIds.length === 0
            ? 'Todos os departamentos'
            : [...new Set(classe.departamentoIds.map((id) => nomeDe(id) ?? FORA_DO_ACESSO))].join(', ')}
        </Campo>
      </dl>
      {isGed && <ClassePrazosAviso classe={classe} />}
    </>
  );

  if (!aoLado) {
    return (
      <Dialog title={rotuloClasse(classe)} onClose={onClose}>
        <ClasseSelos classe={classe} />
        {dados}
      </Dialog>
    );
  }
  return (
    <PainelDaClasse classe={classe}>
      <div className="space-y-4 p-6 pt-4">{dados}</div>
    </PainelDaClasse>
  );
}

function Campo({ nome, children }: { readonly nome: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{nome}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
