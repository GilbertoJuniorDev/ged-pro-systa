import { prefixoDoCodigoDeArquivo } from '@ged/utils';

// "FIN-2026-001", "FIN-2026-002", ... — sigla do departamento dono, ano e sequência.
// Acima de 999 numa mesma dupla departamento/ano o padStart simplesmente deixa de
// preencher com zero ("FIN-2026-1000") — aceito, não é tratado como erro.
// Arquivos anteriores à sigla (ticket #47) guardam o código antigo ("2026-001"): o código
// pode estar impresso em etiquetas físicas, então nunca é regerado.
export function formatArquivoCodigo(sigla: string, ano: number, sequencia: number): string {
  return `${prefixoDoCodigoDeArquivo(sigla, ano)}${String(sequencia).padStart(3, '0')}`;
}
