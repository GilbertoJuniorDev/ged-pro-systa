// RFC 6266: `filename` com fallback ASCII seguro (sem aspas/barra/não-ASCII) para
// clientes antigos; `filename*` (RFC 5987) carrega o nome original em UTF-8.
export function buildContentDisposition(originalName: string): string {
  const asciiFallback = originalName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(originalName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
