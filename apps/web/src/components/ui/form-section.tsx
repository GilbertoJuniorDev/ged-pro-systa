import type { ReactNode } from 'react';

interface Props {
  readonly title: string;
  readonly children: ReactNode;
}

/** Seção de um formulário em janela: agrupa os campos sob um título que o leitor de tela anuncia. */
export function FormSection({ title, children }: Props) {
  return (
    <fieldset className="min-w-0 border-t border-border pt-4">
      <legend className="float-left mb-3 w-full font-heading text-sm font-semibold text-foreground">{title}</legend>
      <div className="clear-both space-y-4">{children}</div>
    </fieldset>
  );
}
