import type { MigrationInterface, QueryRunner } from 'typeorm';

interface NomesGravados {
  readonly id: string;
  readonly nome: string;
  readonly arquivo_nome: string;
}

const LOTE = 1000;

// Um caractere que inicia uma sequência UTF-8 de vários bytes seguido de um que a continua. Só
// reduz o que é lido do banco: quem decide é `decodificar`.
const SUSPEITO = '[\\u00C2-\\u00F4][\\u0080-\\u00BF]';

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** O nome lido como UTF-8, se cada caractere couber em um byte e os bytes formarem UTF-8 válido. */
function decodificar(nome: string): string {
  if (/[^\u0000-\u00FF]/.test(nome)) return nome;
  try {
    return utf8.decode(Buffer.from(nome, 'latin1'));
  } catch {
    return nome;
  }
}

/**
 * O nome gravado, cada etapa da correção e, por último, o nome correto. Há mais de uma etapa quando
 * um Conteúdo baixado com o nome errado foi protocolado de novo. Cada uma é mais curta que a
 * anterior, então sempre termina, e corrigir o resultado outra vez não o muda.
 */
function etapas(gravado: string): readonly [correto: string, ...todas: string[]] {
  const todas: string[] = [];
  let atual = gravado;
  for (;;) {
    todas.push(atual);
    const proximo = decodificar(atual);
    if (proximo === atual) return [atual, ...todas];
    atual = proximo;
  }
}

/**
 * Como a API dá nome ao Documento protocolado sem um. Cópia de propósito: a migration não pode
 * mudar se a regra de @ged/utils mudar.
 */
function nomePeloConteudo(arquivoNome: string): string {
  const semExtensao = arquivoNome.replace(/\.[^./\\]+$/, '').trim();
  const base = semExtensao.length >= 2 ? semExtensao : arquivoNome.trim();
  return base.slice(0, 200);
}

function corrigir(gravado: NomesGravados): NomesGravados {
  const [arquivoNome, ...anteriores] = etapas(gravado.arquivo_nome);
  // O nome herdado do Conteúdo pode ter perdido o fim no limite de 200 caracteres ou no corte de
  // espaços, e sozinho não teria correção. O do Conteúdo está inteiro: herda-se dele outra vez.
  const herdado = anteriores.some((anterior) => nomePeloConteudo(anterior) === gravado.nome);
  // Sem meio emoji no fim, se o limite cair no meio de um.
  const nome = herdado ? nomePeloConteudo(arquivoNome).replace(/[\uD800-\uDBFF]$/, '') : gravado.nome;
  return { id: gravado.id, nome: etapas(nome)[0], arquivo_nome: arquivoNome };
}

// Nomes de Conteúdo e de Documento gravados com o UTF-8 lido como latin1 ("GestÃ£o" em vez de
// "Gestão"). Um nome correto não passa por `decodificar` e fica como está. A Auditoria guarda o que
// foi registrado na época e não muda, nem `updated_at`: ninguém editou o Documento. Alcança também
// a Lixeira. Pode rodar de novo sem efeito.
export class CorrigirNomesComAcento1782950525000 implements MigrationInterface {
  name = 'CorrigirNomesComAcento1782950525000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // O cursor lê a tabela uma vez só, por lotes, e não enxerga as linhas já corrigidas.
    await queryRunner.query(
      `DECLARE nomes_a_corrigir NO SCROLL CURSOR FOR
       SELECT "id", "nome", "arquivo_nome"
       FROM "documents"
       WHERE "arquivo_nome" ~ '${SUSPEITO}' OR "nome" ~ '${SUSPEITO}'
       FOR UPDATE`,
    );
    for (;;) {
      const lote: NomesGravados[] = await queryRunner.query(`FETCH ${LOTE} FROM nomes_a_corrigir`);
      if (lote.length === 0) break;
      await this.gravar(queryRunner, lote);
    }
    await queryRunner.query('CLOSE nomes_a_corrigir');
  }

  // Não há o que desfazer: os nomes corrigidos valem em qualquer versão.
  async down(_queryRunner: QueryRunner): Promise<void> {}

  private async gravar(queryRunner: QueryRunner, lote: readonly NomesGravados[]): Promise<void> {
    const corrigidos = lote.flatMap((gravado) => {
      const correto = corrigir(gravado);
      const igual = correto.nome === gravado.nome && correto.arquivo_nome === gravado.arquivo_nome;
      return igual ? [] : [correto];
    });
    if (corrigidos.length === 0) return;
    await queryRunner.query(
      `UPDATE "documents" d
       SET "nome" = c."nome", "arquivo_nome" = c."arquivo_nome"
       FROM unnest($1::uuid[], $2::text[], $3::text[]) AS c("id", "nome", "arquivo_nome")
       WHERE d."id" = c."id"`,
      [
        corrigidos.map(({ id }) => id),
        corrigidos.map(({ nome }) => nome),
        corrigidos.map(({ arquivo_nome }) => arquivo_nome),
      ],
    );
  }
}
