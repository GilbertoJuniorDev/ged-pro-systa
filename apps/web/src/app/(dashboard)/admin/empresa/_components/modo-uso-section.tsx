'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { MODO_USO } from '@ged/types';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useModoUso, useTrocarModoUso } from '@/hooks/use-modo-uso';
import { usePermissions } from '@/hooks/use-permissions';
import { cn } from '@/lib/utils';
import { MODOS, MUDANCAS_PARA_GED } from './modos';
import { PerfisARever } from './perfis-a-rever';

const AVISO_DA_TROCA =
  'A troca vale para toda a empresa assim que for confirmada. Dossiês e Documentos avulsos sem ' +
  'Classe entram na fila Classificar documentos. As permissões do GED guardadas nos perfis passam a ' +
  'valer. Depois, a volta para o RED não pode ser feita por esta tela.';

/** Aba Modo de uso: RED e GED comparados, o atual marcado e a troca de RED para GED. */
export function ModoUsoSection() {
  const { modoUso, isRed } = useModoUso();

  return (
    <div className="max-w-5xl space-y-6">
      <ul aria-label="Modos de uso" className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {MODOS.map(({ modo, nome, resumo, regras }) => (
          <li
            key={modo}
            aria-label={`${modo}: ${nome}`}
            className={cn(
              'rounded-card border bg-surface p-6 shadow-sm',
              modo === modoUso ? 'border-primary ring-1 ring-primary' : 'border-border',
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold text-foreground">{modo}</h2>
                <p className="font-semibold text-foreground">{nome}</p>
              </div>
              {modo === modoUso && (
                <span className="mt-1 shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold text-primary ring-1 ring-inset ring-primary/40">
                  Modo atual
                </span>
              )}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{resumo}</p>
            <ul className="mt-4 space-y-2">
              {regras.map((regra) => (
                <li key={regra} className="flex items-start gap-2 text-sm text-foreground">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {regra}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      {isRed ? (
        <TrocaParaGed />
      ) : (
        <p className="rounded-card border border-border bg-surface p-4 text-sm text-foreground sm:px-6">
          A troca de GED para RED não pode ser feita por esta tela, porque abandonaria prazos de guarda
          em andamento.
        </p>
      )}
    </div>
  );
}

function TrocaParaGed() {
  const { temNaEmpresa } = usePermissions();
  const trocar = useTrocarModoUso();
  const [confirmando, setConfirmando] = useState(false);

  return (
    <section
      aria-labelledby="modo-mudancas"
      className="rounded-card border border-border bg-surface p-6 shadow-sm"
    >
      <h2 id="modo-mudancas" className="font-semibold text-foreground">
        O que muda ao trocar para GED
      </h2>
      <dl className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        {MUDANCAS_PARA_GED.map(({ titulo, texto }) => (
          <div key={titulo}>
            <dt className="text-sm font-semibold text-foreground">{titulo}</dt>
            <dd className="mt-1 text-sm text-muted-foreground">{texto}</dd>
          </div>
        ))}
      </dl>
      {temNaEmpresa('GERENCIAR_USUARIOS_PERFIS') && <PerfisARever />}
      <p className="mt-4 text-sm text-foreground">
        Depois da troca, a volta para o RED não pode ser feita por esta tela.
      </p>

      {temNaEmpresa('TROCAR_MODO_USO') && (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            className="min-h-11 rounded-pill bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Trocar para GED
          </button>
        </div>
      )}

      {confirmando && (
        <ConfirmDialog
          title="Trocar o Modo de uso para GED?"
          description={AVISO_DA_TROCA}
          confirmLabel="Confirmar troca para GED"
          pendingLabel="Trocando…"
          isPending={trocar.isPending}
          onConfirm={() => trocar.mutate(MODO_USO.GED, { onSuccess: () => setConfirmando(false) })}
          onCancel={() => setConfirmando(false)}
        />
      )}
    </section>
  );
}
