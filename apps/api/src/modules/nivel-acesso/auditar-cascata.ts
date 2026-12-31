import { adicionaisNaAuditoria } from '../acesso/departamentos-adicionais';
import type { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { ItemAuditado } from '../audit-logs/dto/create-audit-log.dto';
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
    const retirados = alteracao.adicionaisRetirados ?? [];
    const perdeuAdicionais = retirados.length > 0;
    const item: ItemAuditado =
      alteracao.entidade === 'Document'
        ? { entidade: alteracao.entidade, nivelAcesso: alteracao.nivelNovo }
        : { entidade: alteracao.entidade };
    void auditLogsService.log({
      usuarioId: contexto.usuarioId,
      acao: 'ELEVAR_NIVEL_ACESSO_EM_CASCATA',
      ...item,
      entidadeId: alteracao.entidadeId,
      dadosAnteriores: {
        nivelAcesso: alteracao.nivelAnterior,
        ...(perdeuAdicionais && { departamentosAdicionais: adicionaisNaAuditoria(retirados) }),
      },
      dadosNovos: {
        nivelAcesso: alteracao.nivelNovo,
        ...(perdeuAdicionais && { departamentosAdicionais: [] }),
        origem: { ...origem },
      },
      ipCliente: contexto.ipCliente,
      userAgent: contexto.userAgent,
    });
  }
}
