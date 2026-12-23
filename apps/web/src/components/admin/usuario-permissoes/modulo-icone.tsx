import { Boxes, FileText, Settings, TriangleAlert, type LucideIcon } from 'lucide-react';

/** O banco guarda o nome técnico do ícone; estes são os que o sistema cadastra. */
const ICONES: Readonly<Record<string, LucideIcon>> = {
  AlertTriangle: TriangleAlert,
  Settings,
  FileText,
};

/** Ícone de um módulo. Sem ícone, ou com um nome desconhecido, mostra o neutro, nunca o texto. */
export function ModuloIcone({ icone }: { readonly icone: string | null }) {
  const Icone = icone !== null && Object.hasOwn(ICONES, icone) ? ICONES[icone] : Boxes;
  return <Icone className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />;
}
