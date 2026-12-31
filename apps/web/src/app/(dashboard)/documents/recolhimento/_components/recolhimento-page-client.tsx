'use client';

import { useState } from 'react';
import { TIPO_ATO } from '@ged/types';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useItensDoAto } from '@/hooks/use-atos';
import { usePermissions } from '@/hooks/use-permissions';
import { ItensDoAto } from '@/components/gestao-documental/atos/itens-do-ato';
import { COLUNA_DECISAO, COLUNAS_DA_REGRA } from '@/components/gestao-documental/avaliacao/colunas-da-avaliacao';
import { motivoDoImpedimento } from '@/components/gestao-documental/itens';
import { EmptyState } from '@/components/ui/empty-state';

const LIMIT = 20;

export function RecolhimentoPageClient() {
  const { temNoDepartamento } = usePermissions();
  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground">Recolhimento</h2>
        <p className="text-muted-foreground">
          Dossiês e Documentos avulsos avaliados para Guarda permanente, à espera de passar à Fase
          Permanente. O que é recolhido nunca mais pode ser eliminado.
        </p>
      </div>
      {temNoDepartamento('TRANSFERIR_RECOLHER') ? (
        <Recolher />
      ) : (
        <EmptyState title="Você não tem permissão para recolher documentos." />
      )}
    </main>
  );
}

function Recolher() {
  const { departmentId } = useActiveDepartment();
  const [page, setPage] = useState(1);
  const itens = useItensDoAto({ tipo: TIPO_ATO.RECOLHIMENTO, departamentoId: departmentId, page, limit: LIMIT });

  return (
    <ItensDoAto
      tipo={TIPO_ATO.RECOLHIMENTO}
      label="Itens para recolher"
      itens={itens}
      page={page}
      limit={LIMIT}
      onPageChange={setPage}
      colunas={[...COLUNAS_DA_REGRA, COLUNA_DECISAO]}
      vazio="Nenhum item avaliado para Guarda permanente à espera de Recolhimento."
      motivoSemAto={motivoDoImpedimento}
    />
  );
}
