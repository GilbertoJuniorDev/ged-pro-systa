import { createRequire } from 'node:module';
import path from 'node:path';

interface Conexao {
  connect(): Promise<unknown>;
  query(sql: string, valores: readonly unknown[]): Promise<{ readonly rowCount: number | null }>;
  end(): Promise<void>;
}

/**
 * Deixa um Documento sem departamento, como os que já existiam assim: todo Documento novo entra num
 * departamento, e nenhuma rota o tira de lá. Grava no banco local (`DATABASE_URL`), pelo `pg` da API.
 */
export async function deixarSemDepartamento(documentoId: string): Promise<void> {
  const url = process.env['DATABASE_URL'] ?? '';
  if (!URL.canParse(url) || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    throw new Error('Defina DATABASE_URL com o banco local desta API: o teste precisa de um Documento sem departamento.');
  }
  const daApi = createRequire(path.resolve(__dirname, '../../../../api/package.json'));
  const { Client } = daApi('pg') as { readonly Client: new (opcoes: { connectionString: string }) => Conexao };
  const banco = new Client({ connectionString: url });
  await banco.connect();
  try {
    const { rowCount } = await banco.query('UPDATE documents SET departamento_id = NULL WHERE id = $1', [documentoId]);
    if (rowCount !== 1) throw new Error(`O Documento ${documentoId} não está no banco de DATABASE_URL.`);
  } finally {
    await banco.end();
  }
}
