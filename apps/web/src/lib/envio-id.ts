/**
 * UUID v4. `crypto.randomUUID` só existe em HTTPS, e há instalações em rede interna sem ele.
 */
function novoUuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/** O mesmo ficheiro, escolhido de novo, tem a mesma. */
export const identidadeDoFicheiro = (file: File) => `${file.lastModified}|${file.size}|${file.name}`;

/** O id do envio de cada ficheiro num formulário aberto. Repetido, a API não registra outra vez. */
export class EnvioIds {
  private readonly ids = new Map<string, string>();

  de(file: File): string {
    const chave = identidadeDoFicheiro(file);
    const id = this.ids.get(chave) ?? novoUuid();
    this.ids.set(chave, id);
    return id;
  }

  /** O próximo envio do mesmo ficheiro será outro. */
  esquecer(file: File): void {
    this.ids.delete(identidadeDoFicheiro(file));
  }
}
