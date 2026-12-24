/**
 * Selo de um Documento protocolado sem departamento. Ele aparece em Avulsos, Lixeira, Exclusões
 * pendentes e Classificar qualquer que seja o Departamento ativo, para nunca ficar inalcançável.
 */
export function SemDepartamentoBadge() {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium text-warning ring-1 ring-inset ring-warning/40">
      Sem departamento
    </span>
  );
}
