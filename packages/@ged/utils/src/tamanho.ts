const UNIDADES = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Tamanho em até uma casa decimal, no formato brasileiro: "1,5 GB". */
export function formatBytes(bytes: number): string {
  let valor = bytes;
  let unidade = 0;
  while (valor >= 1024 && unidade < UNIDADES.length - 1) {
    valor /= 1024;
    unidade += 1;
  }
  return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${UNIDADES[unidade]}`;
}
