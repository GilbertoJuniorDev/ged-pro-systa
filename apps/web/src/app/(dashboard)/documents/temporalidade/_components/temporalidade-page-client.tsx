'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useClasses, useTemporalidadesVigentes } from '@/hooks/use-classes';
import { usePermissions } from '@/hooks/use-permissions';
import { Pagination } from '@/components/ui/pagination';
import { SearchInput } from '@/components/ui/search-input';
import { casaComBusca, montarArvore } from '@/components/admin/plano-classificacao/arvore-classes';
import { PERMISSAO_GERIR_PLANO } from '@/components/admin/plano-classificacao/plano-classificacao-page-client';
import { PublicarTemporalidadeDialog } from '@/components/admin/plano-classificacao/publicar-temporalidade-dialog';
import { TabelaTemporalidade, type LinhaTemporalidade } from './tabela-temporalidade';
import { TemporalidadeDialog } from './temporalidade-dialog';

const POR_PAGINA = 50;

/** Tabela de Temporalidade: o único lugar em que se definem os prazos e a Destinação. */
export function TemporalidadePageClient({ classeInicial }: { readonly classeInicial?: string }) {
  const router = useRouter();
  const classes = useClasses();
  const vigentes = useTemporalidadesVigentes();
  const podeEditar = usePermissions().hasPermission(PERMISSAO_GERIR_PLANO);
  const [busca, setBusca] = useState('');
  const [page, setPage] = useState(1);
  const [abertaId, setAbertaId] = useState<string | null>(classeInicial ?? null);
  const [editadaId, setEditadaId] = useState<string | null>(null);

  const linhas = useMemo<readonly LinhaTemporalidade[] | undefined>(() => {
    if (!classes.data || !vigentes.data) return undefined;
    const porClasse = new Map(vigentes.data.map((t) => [t.classeId, t]));
    return montarArvore(classes.data).map(({ classe }) => ({ classe, vigente: porClasse.get(classe.id) }));
  }, [classes.data, vigentes.data]);
  const encontradas = linhas?.filter(({ classe }) => casaComBusca(classe, busca));
  const aberta = linhas?.find(({ classe }) => classe.id === abertaId);
  const editada = linhas?.find(({ classe }) => classe.id === editadaId);

  function fechar(): void {
    setAbertaId(null);
    // Recarregar ou voltar não deve reabrir o que já foi fechado.
    if (classeInicial) router.replace('/documents/temporalidade', { scroll: false });
  }

  return (
    <main className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-foreground">Tabela de Temporalidade</h2>
        <p className="text-muted-foreground">
          Prazos de guarda e Destinação de cada Classe. Cada alteração publica uma nova versão, e as
          anteriores ficam no histórico.
        </p>
      </div>

      {linhas && abertaId && !aberta && (
        <p role="alert" className="mb-4 text-sm text-danger">
          A Classe pedida não existe ou está fora do seu acesso.
        </p>
      )}

      <SearchInput
        value={busca}
        onChange={(texto) => {
          setBusca(texto);
          setPage(1);
        }}
        placeholder="Buscar por código ou nome"
        className="mb-4 sm:max-w-sm"
      />
      <TabelaTemporalidade
        linhas={encontradas?.slice((page - 1) * POR_PAGINA, page * POR_PAGINA)}
        erro={classes.isError || vigentes.isError}
        buscando={busca.trim() !== ''}
        onAbrir={setAbertaId}
        onEditar={podeEditar ? setEditadaId : undefined}
      />
      {encontradas && (
        <Pagination
          total={encontradas.length}
          page={page}
          limit={POR_PAGINA}
          onPageChange={setPage}
          itemLabel={['Classe', 'Classes']}
        />
      )}

      {aberta && (
        <TemporalidadeDialog
          classe={aberta.classe}
          onClose={fechar}
          onEditar={podeEditar ? () => setEditadaId(aberta.classe.id) : undefined}
        />
      )}
      {editada && (
        <PublicarTemporalidadeDialog
          classe={editada.classe}
          vigente={editada.vigente}
          onClose={() => setEditadaId(null)}
        />
      )}
    </main>
  );
}
