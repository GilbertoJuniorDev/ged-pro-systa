import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/breadcrumb';
import { EXPLORER_VIEW_LABELS } from '@/components/documents/explorer/explorer-tabs';
import { enderecoDoDossie, type LocalizacaoDoDocumento } from '@/hooks/use-localizacao-do-documento';
import type { ExplorerView } from '@/hooks/use-explorer-params';
import { tituloDoArquivo } from '@/lib/arquivos';

const aba = (view: ExplorerView): BreadcrumbItem => ({
  label: EXPLORER_VIEW_LABELS[view],
  href: view === 'arquivos' ? '/documents' : `/documents?view=${view}`,
});

function caminho(localizacao: LocalizacaoDoDocumento): BreadcrumbItem[] {
  const { dossie, arquivo } = localizacao;
  if (dossie.estado === 'nenhum') return [aba('avulsos')];
  if (dossie.estado === 'carregando' || arquivo.estado === 'carregando') return [{ label: 'Carregando…' }];
  if (dossie.estado !== 'aberto') return [aba('documentos')];
  const doDossie = { label: dossie.item.nome, href: enderecoDoDossie(localizacao) };
  if (arquivo.estado !== 'aberto') return [aba('dossies'), doDossie];
  return [
    aba('arquivos'),
    { label: tituloDoArquivo(arquivo.item), href: `/documents?arquivo=${arquivo.item.id}` },
    doDossie,
  ];
}

/** Do Acervo até o Documento, passando pelo Arquivo e pelo Dossiê que a pessoa pode ver. */
export function DocumentTrilha({ nome, localizacao }: { readonly nome: string; readonly localizacao: LocalizacaoDoDocumento }) {
  return <Breadcrumb items={[{ label: 'Acervo', href: '/documents' }, ...caminho(localizacao), { label: nome }]} />;
}
