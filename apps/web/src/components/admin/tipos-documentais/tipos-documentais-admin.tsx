'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { TipoDocumentalDto } from '@/types';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  useCreateTipoDocumental,
  useDeleteTipoDocumental,
  useTiposDocumentais,
  useUpdateTipoDocumental,
} from '@/hooks/use-tipos-documentais';

const schema = z.object({
  nome: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  descricao: z.string().max(255, 'Máximo 255 caracteres'),
});

type FormData = z.infer<typeof schema>;

const INPUT_CLASS =
  'w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';

interface FormDialogProps {
  // Ausente = cadastro de um novo Tipo documental.
  readonly tipo?: TipoDocumentalDto;
  readonly onClose: () => void;
}

function TipoDocumentalFormDialog({ tipo, onClose }: FormDialogProps) {
  const create = useCreateTipoDocumental();
  const update = useUpdateTipoDocumental();
  const isPending = create.isPending || update.isPending;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { nome: tipo?.nome ?? '', descricao: tipo?.descricao ?? '' },
  });

  function onSubmit(data: FormData) {
    const payload = { nome: data.nome, descricao: data.descricao.trim() || null };
    if (tipo) {
      update.mutate({ id: tipo.id, payload }, { onSuccess: onClose });
    } else {
      create.mutate(payload, { onSuccess: onClose });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tipo-documental-dialog-title"
    >
      <div className="bg-surface-elevated border border-border rounded-2xl shadow-xl w-full max-w-md mx-4 p-6">
        <h2 id="tipo-documental-dialog-title" className="text-base font-semibold text-foreground mb-5">
          {tipo ? 'Editar Tipo documental' : 'Novo Tipo documental'}
        </h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="tipo-documental-nome">
              Nome <span className="text-danger">*</span>
            </label>
            <input
              id="tipo-documental-nome"
              {...register('nome')}
              placeholder="ex: Ofício"
              className={`${INPUT_CLASS} ${errors.nome ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.nome && <p className="text-danger text-xs mt-1">{errors.nome.message}</p>}
          </div>
          <div>
            <label className="block text-sm text-muted-foreground mb-1" htmlFor="tipo-documental-descricao">
              Descrição
            </label>
            <textarea
              id="tipo-documental-descricao"
              {...register('descricao')}
              rows={2}
              placeholder="Quando usar este tipo..."
              className={`${INPUT_CLASS} resize-none ${errors.descricao ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.descricao && <p className="text-danger text-xs mt-1">{errors.descricao.message}</p>}
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm bg-primary hover:bg-primary-hover text-primary-foreground rounded-lg transition-colors disabled:opacity-50"
            >
              {isPending ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const TH_CLASS = 'px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider';
const ACAO_CLASS =
  'px-3 py-1 text-xs border rounded-lg transition-colors disabled:opacity-50';

/** Cadastro de Tipos documentais (Configurações): lista, cadastra, edita, desativa e exclui. */
export function TiposDocumentaisAdmin() {
  const { data: tipos, isLoading, isError } = useTiposDocumentais();
  const update = useUpdateTipoDocumental();
  const remove = useDeleteTipoDocumental();
  // `null` = cadastro novo; `undefined` = diálogo fechado.
  const [formTarget, setFormTarget] = useState<TipoDocumentalDto | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<TipoDocumentalDto | null>(null);

  return (
    <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6 lg:p-8">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Tipos documentais</h2>
          <p className="text-muted-foreground">
            Lista controlada escolhida ao Protocolar (Ofício, Contrato, Ata…). Desative um tipo
            para tirá-lo da escolha sem afetar os documentos que já o usam.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormTarget(null)}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-medium rounded-xl transition-colors self-start sm:self-auto"
        >
          Novo Tipo documental
        </button>
      </div>

      {isError ? (
        <p className="text-danger text-sm py-4">Erro ao carregar os Tipos documentais.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-foreground/5">
                <th className={`${TH_CLASS} text-left`}>Nome</th>
                <th className={`${TH_CLASS} text-left`}>Descrição</th>
                <th className={`${TH_CLASS} text-left`}>Status</th>
                <th className={`${TH_CLASS} text-right`}>Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6">
                    <div className="h-4 w-1/2 rounded bg-border animate-pulse" />
                  </td>
                </tr>
              ) : !tipos || tipos.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                    <p>Nenhum Tipo documental cadastrado.</p>
                    <p className="text-xs">Cadastre os tipos para que possam ser escolhidos ao Protocolar.</p>
                  </td>
                </tr>
              ) : (
                tipos.map((tipo) => (
                  <tr key={tipo.id} className="hover:bg-foreground/5 transition-colors">
                    <td className="px-4 py-3 text-foreground font-medium">{tipo.nome}</td>
                    <td className="px-4 py-3 text-muted-foreground">{tipo.descricao ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ring-1 ring-inset ${
                          tipo.isActive ? 'ring-success/40 text-success' : 'ring-border text-muted-foreground'
                        }`}
                      >
                        {tipo.isActive ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setFormTarget(tipo)}
                          className={`${ACAO_CLASS} text-primary hover:text-primary-hover border-primary/40 hover:border-primary`}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={update.isPending}
                          onClick={() =>
                            update.mutate({ id: tipo.id, payload: { isActive: !tipo.isActive } })
                          }
                          className={`${ACAO_CLASS} text-muted-foreground hover:text-foreground border-border hover:border-muted-foreground`}
                        >
                          {tipo.isActive ? 'Desativar' : 'Ativar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tipo)}
                          className={`${ACAO_CLASS} text-danger border-danger/30 hover:border-danger`}
                        >
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {formTarget !== undefined && (
        <TipoDocumentalFormDialog
          tipo={formTarget ?? undefined}
          onClose={() => setFormTarget(undefined)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Excluir Tipo documental?"
          description={`"${deleteTarget.nome}" será excluído. Um tipo já usado por documentos não pode ser excluído — desative-o.`}
          confirmLabel="Excluir"
          pendingLabel="Excluindo…"
          tone="danger"
          isPending={remove.isPending}
          onConfirm={() => remove.mutate(deleteTarget.id, { onSettled: () => setDeleteTarget(null) })}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </main>
  );
}
