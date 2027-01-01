'use client';

import { Download } from 'lucide-react';
import { STATUS_LISTAGEM, type ListagemDto } from '@ged/types';
import { useBaixarPdf } from '@/hooks/use-baixar-pdf';

/** Os PDFs que a Listagem já tem: a relação, o Edital publicado e o termo da execução. */
export function PdfsDaListagem({ listagem }: { readonly listagem: ListagemDto }) {
  const baixar = useBaixarPdf();
  const { id, numero, status, editalPublicadoEm } = listagem;
  const pdfs = [
    { rota: 'listagem', rotulo: 'Listagem (PDF)', ficheiro: 'listagem-de-eliminacao', existe: true },
    { rota: 'edital', rotulo: 'Edital (PDF)', ficheiro: 'edital-de-ciencia', existe: editalPublicadoEm !== null },
    {
      rota: 'termo',
      rotulo: 'Termo de Eliminação (PDF)',
      ficheiro: 'termo-de-eliminacao',
      existe: status === STATUS_LISTAGEM.EXECUTADA,
    },
  ].filter(({ existe }) => existe);

  return (
    <div role="group" aria-label="PDFs da Listagem" className="flex flex-wrap gap-2">
      {pdfs.map(({ rota, rotulo, ficheiro }) => (
        <button
          key={rota}
          type="button"
          disabled={baixar.isPending}
          onClick={() =>
            baixar.mutate({
              path: `/eliminacao/listagens/${id}/pdf/${rota}`,
              filename: `${ficheiro}-${numero.replace('/', '-')}.pdf`,
            })
          }
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="size-4" aria-hidden="true" />
          {rotulo}
        </button>
      ))}
    </div>
  );
}
