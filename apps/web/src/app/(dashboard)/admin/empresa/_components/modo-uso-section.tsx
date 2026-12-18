'use client';

import { useState } from 'react';
import { MODO_USO } from '@ged/types';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useModoUso, useTrocarModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';

/** Permissão "trocar modo de uso" (espelha `PERMISSAO_TROCAR_MODO_USO` da API). */
const PERMISSAO_TROCAR_MODO_USO = 'MODO_USO_CHANGE';

const DESCRICAO_MODO = {
  RED: 'Repositório Eletrônico de Documentos: guarda e consulta do Acervo, sem ciclo de vida.',
  GED: 'Gerenciador Eletrônico de Documentos: Classe obrigatória, Fases, prazos de guarda e Destinação.',
} as const;

const AVISO_TROCA_PARA_GED =
  'No modo GED todo Dossiê e Documento avulso precisa de Classe: o que estiver sem Classe ' +
  'entra na fila Classificar documentos e não conta prazo até ser classificado. Passam a ' +
  'valer Fases, prazos de guarda e Destinação, e o menu Gestão documental aparece. ' +
  'A volta para o modo RED não fica disponível pela interface.';

export function ModoUsoSection() {
  const { modoUso, isRed } = useModoUso();
  const { hasPermission } = usePermissions();
  const trocar = useTrocarModoUso();
  const [confirmando, setConfirmando] = useState(false);

  const podeTrocar = isRed && hasPermission(PERMISSAO_TROCAR_MODO_USO);

  return (
    <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h3 className="text-base font-semibold text-foreground">Modo de uso</h3>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-primary/40 text-primary">
          Modo {modoUso}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">{DESCRICAO_MODO[modoUso]}</p>

      {podeTrocar && (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            className="rounded-pill bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Trocar para GED
          </button>
        </div>
      )}

      {!isRed && (
        <p className="mt-4 text-xs text-muted-foreground">
          A troca do modo GED para o RED não é feita pela interface — fale com o suporte da Systa.
        </p>
      )}

      {confirmando && (
        <ConfirmDialog
          title="Trocar o Modo de uso para GED?"
          description={AVISO_TROCA_PARA_GED}
          confirmLabel="Confirmar troca para GED"
          pendingLabel="Trocando..."
          isPending={trocar.isPending}
          onConfirm={() =>
            trocar.mutate(MODO_USO.GED, { onSuccess: () => setConfirmando(false) })
          }
          onCancel={() => setConfirmando(false)}
        />
      )}
    </section>
  );
}
