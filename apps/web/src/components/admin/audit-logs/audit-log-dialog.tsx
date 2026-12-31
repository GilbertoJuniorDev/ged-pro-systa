'use client';

import { useId, type ReactNode } from 'react';
import type { AuditLogDto } from '@/types';
import { useModoUso } from '@/hooks/use-modo-uso';
import { Dialog } from '@/components/ui/dialog';
import { InfoNote } from '@/components/ui/info-note';
import { ListTable } from '@/components/ui/list-table';
import { separarAlteracoes } from './audit-changes';
import { campoLabel, valorLabel } from './audit-fields';
import { acaoLabel, itemLabel } from './audit-vocabulary';

/** No lugar do que identifica um Documento que a pessoa não pode abrir. A API não manda o resto. */
export const ITEM_SIGILOSO = 'Item sigiloso';

interface Props {
  readonly log: AuditLogDto;
  readonly onClose: () => void;
}

/** Um registro da Auditoria: o que mudou, em palavras, e os dados como foram gravados. */
export function AuditLogDialog({ log, onClose }: Props) {
  const { modoUso } = useModoUso();
  const { alterados, iguais } = separarAlteracoes(log);

  /** Sem aquele lado inteiro (criação, remoção), basta o traço. */
  const lado = (campo: string, valor: unknown, dados: AuditLogDto['dadosNovos']) => {
    if (dados === null) return '—';
    return valor === undefined ? 'Não registrado' : valorLabel(campo, valor, modoUso);
  };

  return (
    <Dialog
      title="Detalhes do registro"
      size="lg"
      description={
        <>
          <span className="block text-base font-medium text-foreground">{acaoLabel(log.acao)}</span>
          <span className="block">{new Date(log.createdAt).toLocaleString('pt-BR')}</span>
        </>
      }
      onClose={onClose}
    >
      {log.itemSigiloso && (
        <InfoNote>
          <p className="font-medium">{ITEM_SIGILOSO}</p>
          <p>Você não pode abrir este documento. O ID dele e o que o registro guarda ficam ocultos.</p>
        </InfoNote>
      )}
      {alterados.length > 0 && (
        <Secao titulo="Alterações">
          <ListTable
            label="Alterações"
            columns={[
              { header: 'Campo', cell: ({ campo }) => campoLabel(campo), className: 'wrap-break-word' },
              {
                header: 'Valor antigo',
                cell: ({ campo, antes }) => lado(campo, antes, log.dadosAnteriores),
                className: 'wrap-anywhere',
              },
              {
                header: 'Valor novo',
                cell: ({ campo, depois }) => lado(campo, depois, log.dadosNovos),
                className: 'wrap-anywhere text-foreground',
              },
            ]}
            rows={alterados}
            rowKey={({ campo }) => campo}
            rowLabel={({ campo }) => campoLabel(campo)}
            empty={{ title: 'Nenhum campo mudou.' }}
          />
        </Secao>
      )}
      {alterados.length === 0 && !log.itemSigiloso && (
        <p className="text-sm text-muted-foreground">
          {iguais.length > 0 ? 'Nenhum campo mudou.' : 'Este registro não guarda alterações de campos.'}
        </p>
      )}

      {iguais.length > 0 && (
        <Secao titulo="Sem alteração">
          <dl className="space-y-2">
            {iguais.map(({ campo, depois }) => (
              <Dado key={campo} nome={campoLabel(campo)}>
                {valorLabel(campo, depois, modoUso)}
              </Dado>
            ))}
          </dl>
        </Secao>
      )}

      <Secao titulo="Dados do registro">
        <dl className="space-y-2">
          <Dado nome="Feito por">{log.usuarioNome}</Dado>
          {log.pessoaNome && <Dado nome="Usuário afetado">{log.pessoaNome}</Dado>}
          <Dado nome="Tipo de item">{log.entidade && itemLabel(log.entidade)}</Dado>
          <Dado nome="ID do item">{log.itemSigiloso ? ITEM_SIGILOSO : log.entidadeId}</Dado>
          <Dado nome="ID do usuário">{log.usuarioId}</Dado>
          <Dado nome="Endereço IP">{log.ipCliente}</Dado>
          <Dado nome="Navegador">{log.userAgent}</Dado>
          <Dado nome="Código da ação">{log.acao}</Dado>
          <Dado nome="Código do tipo de item">{log.entidade}</Dado>
          <Dado nome="ID do registro">{log.id}</Dado>
        </dl>
      </Secao>
    </Dialog>
  );
}

function Secao({ titulo, children }: { readonly titulo: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-2 text-sm font-semibold text-foreground">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function Dado({ nome, children }: { readonly nome: string; readonly children: string | null }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 text-sm">
      <dt className="text-muted-foreground">{nome}</dt>
      <dd className="wrap-anywhere text-foreground">{children ?? '—'}</dd>
    </div>
  );
}
