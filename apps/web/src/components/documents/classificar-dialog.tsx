'use client';

import { useState } from 'react';
import { useActiveDepartment, useDepartmentName } from '@/hooks/use-active-department';
import { useClassificarEmLote } from '@/hooks/use-classificar-documentos';
import { Dialog } from '@/components/ui/dialog';
import { ClasseField } from './classe-field';

export interface ItemSemClasse {
  readonly tipo: 'documento' | 'dossie';
  readonly id: string;
  readonly nome: string;
  readonly departamentoId: string | null;
}

interface Props {
  readonly item: ItemSemClasse;
  readonly onClose: () => void;
  /** Recebeu a Classe; a janela fecha em seguida. */
  readonly onClassificado?: () => void;
}

/** Dá Classe a um Dossiê ou Documento avulso (GED). O mesmo ato da fila Classificar documentos. */
export function ClassificarDialog({ item, onClose, onClassificado }: Props) {
  const classificar = useClassificarEmLote();
  const { departmentId } = useActiveDepartment();
  const nomeDepartamento = useDepartmentName();
  const [classeId, setClasseId] = useState('');
  // Documento sem departamento passa a ser do Departamento ativo.
  const semDepartamento = item.departamentoId === null;

  function confirmar(): void {
    classificar.mutate(
      {
        classeId,
        dossieIds: item.tipo === 'dossie' ? [item.id] : [],
        documentIds: item.tipo === 'documento' ? [item.id] : [],
        ...(semDepartamento ? { departamentoId: departmentId } : {}),
      },
      {
        onSuccess: () => {
          onClassificado?.();
          onClose();
        },
      },
    );
  }

  return (
    <Dialog
      title={item.tipo === 'dossie' ? 'Classificar dossiê' : 'Classificar documento'}
      description={
        semDepartamento
          ? `"${item.nome}" está sem departamento. Ao classificar, ele vai para ${nomeDepartamento(departmentId ?? null) ?? '—'}, o Departamento ativo.`
          : `"${item.nome}"`
      }
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        confirmar();
      }}
      submitLabel="Classificar"
      pendingLabel="Classificando…"
      submitDisabled={classeId === ''}
      isPending={classificar.isPending}
      isDirty={classeId !== ''}
    >
      <ClasseField
        id="classificar-classe"
        departamentoId={item.departamentoId ?? departmentId}
        value={classeId}
        onChange={setClasseId}
        hint="Só aparecem as Classes disponíveis ao departamento."
      />
    </Dialog>
  );
}
