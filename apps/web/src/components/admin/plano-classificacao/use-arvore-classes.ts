import { useMemo, useState } from 'react';
import type { ClasseDto } from '@/types';
import { ancestrais, buscarNaArvore, montarArvore, nosVisiveis } from './arvore-classes';

/** O que está expandido na árvore do Plano, com e sem busca. Abre com o primeiro nível expandido. */
export function useArvoreClasses(classes: readonly ClasseDto[]) {
  const [busca, setBusca] = useState('');
  const [abertas, setAbertas] = useState<ReadonlySet<string> | null>(null);
  // Na busca tudo vem expandido; o que se recolhe nela não mexe na árvore de fora.
  const [fechadasNaBusca, setFechadasNaBusca] = useState<ReadonlySet<string>>(new Set());
  const buscando = busca.trim() !== '';

  const todos = useMemo(() => montarArvore(classes), [classes]);
  const resultado = useMemo(
    () => (buscando ? buscarNaArvore(classes, todos, busca) : null),
    [buscando, classes, todos, busca],
  );
  const maes = (resultado?.nos ?? todos).filter((no) => no.temFilhas);
  const idsAbertos = useMemo(() => {
    const mostrados = resultado?.nos ?? todos;
    if (resultado) return new Set(mostrados.map((no) => no.classe.id).filter((id) => !fechadasNaBusca.has(id)));
    return abertas ?? new Set(mostrados.filter((no) => no.nivel === 0).map((no) => no.classe.id));
  }, [resultado, todos, abertas, fechadasNaBusca]);
  const visiveis = useMemo(
    () => nosVisiveis(resultado?.nos ?? todos, idsAbertos),
    [resultado, todos, idsAbertos],
  );

  function alternar(ids: readonly string[], abrir: boolean): void {
    if (buscando) {
      setFechadasNaBusca((atual) => mudar(atual, ids, !abrir));
    } else {
      setAbertas(mudar(idsAbertos, ids, abrir));
    }
  }

  return {
    busca,
    buscar: (texto: string) => {
      setBusca(texto);
      setFechadasNaBusca(new Set());
    },
    todos,
    visiveis,
    abertas: idsAbertos,
    achadas: resultado?.achadas,
    alternar,
    alternarTudo: (abrir: boolean) => alternar(maes.map((no) => no.classe.id), abrir),
    /** Limpa a busca e expande a Classe mãe dada e tudo acima dela. */
    revelarDentroDe: (maeId: string | null) => {
      setBusca('');
      const base = abertas ?? new Set(todos.filter((no) => no.nivel === 0).map((no) => no.classe.id));
      setAbertas(maeId ? mudar(base, [maeId, ...ancestrais(todos, maeId)], true) : base);
    },
  };
}

function mudar(atual: ReadonlySet<string>, ids: readonly string[], incluir: boolean): ReadonlySet<string> {
  const novo = new Set(atual);
  for (const id of ids) {
    if (incluir) novo.add(id);
    else novo.delete(id);
  }
  return novo;
}
