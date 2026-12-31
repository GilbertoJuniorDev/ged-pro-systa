import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { AuditLog, User } from '@ged/database';
import type { AuditAction } from '@ged/types';
import { formasDoId, idComoNoBanco } from './id-no-registro';

const PESSOA = 'User';
/** Os atos que guardam o nome que a pessoa tinha. */
const COM_NOME: readonly AuditAction[] = ['CRIAR_USUARIO', 'ATUALIZAR_USUARIO', 'DELETAR_USUARIO'];

export interface NomesDoRegistro {
  /** De quem agiu. */
  readonly usuarioNome: string | null;
  /** De quem sofreu o ato, quando o registro é de um usuário. */
  readonly pessoaNome: string | null;
}

/**
 * Os nomes das pessoas citadas nos registros. O de uma conta excluída é o último que a Auditoria guardou:
 * a exclusão o grava. Quem agiu nunca é excluído (`UsersService.remove`).
 */
@Injectable()
export class PessoasNaAuditoria {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Lê uma vez só o que a página inteira precisa. */
  async nomes(registros: readonly AuditLog[]): Promise<(registro: AuditLog) => NomesDoRegistro> {
    const { manager } = this.dataSource;
    const afetadas = [...new Set(registros.flatMap((registro) => idDaPessoa(registro) ?? []))];
    const ids = [...new Set([...registros.flatMap(({ usuarioId }) => usuarioId ?? []), ...afetadas])];
    const usuarios =
      ids.length === 0 ? [] : await manager.find(User, { where: { id: In(ids) }, select: { id: true, name: true } });
    const atuais = new Map(usuarios.map(({ id, name }) => [id, name]));
    const excluidas = await nomesGuardados(manager, afetadas.filter((id) => !atuais.has(id)));

    return (registro) => {
      const pessoaId = idDaPessoa(registro);
      return {
        usuarioNome: (registro.usuarioId && atuais.get(registro.usuarioId)) ?? null,
        pessoaNome: (pessoaId && (atuais.get(pessoaId) ?? excluidas.get(pessoaId))) ?? null,
      };
    };
  }
}

const idDaPessoa = ({ entidade, entidadeId }: AuditLog): string | null =>
  entidade === PESSOA ? idComoNoBanco(entidadeId) : null;

async function nomesGuardados(manager: EntityManager, ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map();
  const registros = await manager.find(AuditLog, {
    where: { entidade: PESSOA, entidadeId: In(ids.flatMap(formasDoId)), acao: In([...COM_NOME]) },
    select: { id: true, entidade: true, entidadeId: true, dadosAnteriores: true, dadosNovos: true, createdAt: true },
  });
  const nomes = new Map<string, string>();
  // O mais recente fica por último, e vale.
  for (const registro of registros.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const id = idDaPessoa(registro);
    const nome = (registro.dadosNovos ?? registro.dadosAnteriores)?.['name'];
    if (id !== null && typeof nome === 'string' && nome !== '') nomes.set(id, nome);
  }
  return nomes;
}
