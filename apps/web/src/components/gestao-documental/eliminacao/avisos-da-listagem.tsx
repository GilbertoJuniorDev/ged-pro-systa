import { STATUS_LISTAGEM, type ListagemDto } from '@ged/types';
import { formatarDataCivil } from '@/lib/utils';
import { InfoNote } from '@/components/ui/info-note';

/** Como a Listagem terminou, ou o que ela espera e por que a decisão não é de quem está vendo. */
export function AvisosDaListagem({ listagem }: { readonly listagem: ListagemDto }) {
  const { status, motivoRecusa, decididaPorNome, editalAte, montadaPorVoce } = listagem;

  if (status === STATUS_LISTAGEM.RECUSADA) {
    return (
      <Fim>
        {`Listagem recusada por ${decididaPorNome ?? 'usuário removido'}. Motivo: ${motivoRecusa ?? 'não informado'}. Os itens voltaram a poder entrar em outra Listagem.`}
      </Fim>
    );
  }
  if (status === STATUS_LISTAGEM.CANCELADA) {
    return <Fim>Listagem cancelada. Os itens voltaram a poder entrar em outra Listagem.</Fim>;
  }
  if (status === STATUS_LISTAGEM.EXECUTADA) return null;

  return (
    <div className="mb-6 space-y-3 empty:hidden">
      {status === STATUS_LISTAGEM.EM_EDITAL && editalAte && (
        <InfoNote>
          <p>{`O Edital de ciência está publicado. A execução é liberada depois de ${formatarDataCivil(editalAte)}, fim do prazo para manifestação.`}</p>
        </InfoNote>
      )}
      {montadaPorVoce && (
        <InfoNote>
          <p>
            Você montou esta Listagem, então aprovar, recusar e executar cabem a outra pessoa, com a
            permissão Aprovar eliminação. Você pode cancelá-la enquanto não for executada.
          </p>
        </InfoNote>
      )}
    </div>
  );
}

const Fim = ({ children }: { readonly children: string }) => (
  <p role="note" className="mb-6 rounded-card border border-border bg-surface p-4 text-sm wrap-anywhere text-foreground">
    {children}
  </p>
);
