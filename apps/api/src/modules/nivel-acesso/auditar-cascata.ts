import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AlteracaoNivelAcesso } from './nivel-acesso-cascata.service';

export interface OrigemCascata {
  readonly entidade: 'Arquivo' | 'Dossie';
  readonly entidadeId: string;
}

export interface ContextoAuditoria {
  readonly usuarioId: string;
  readonly ipCliente: string | null;
  readonly userAgent: string | null;
}

// Uma entrada de auditoria por item elevado em cascata, apontando o contêiner de origem.
export function auditarCascataNivelAcesso(
  auditLogsService: AuditLogsService,
  alteracoes: readonly AlteracaoNivelAcesso[],
  origem: OrigemCascata,
  contexto: ContextoAuditoria,
): void {
  for (const alteracao of alteracoes) {
    void auditLogsService.log({
      usuarioId: contexto.usuarioId,
      acao: 'ELEVAR_NIVEL_ACESSO_EM_CASCATA',
      entidade: alteracao.entidade,
      entidadeId: alteracao.entidadeId,
      dadosAnteriores: { nivelAcesso: alteracao.nivelAnterior },
      dadosNovos: { nivelAcesso: alteracao.nivelNovo, origem: { ...origem } },
      ipCliente: contexto.ipCliente,
      userAgent: contexto.userAgent,
    });
  }
}
