/** Selo de um Documento protocolado sem departamento: aparece só em Avulsos e no próprio detalhe. */
export function SemDepartamentoBadge() {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium text-warning ring-1 ring-inset ring-warning/40">
      Sem departamento
    </span>
  );
}
