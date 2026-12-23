'use client';

import { useTemporalidadesVigentes } from '@/hooks/use-classes';
import {
  DESTINACAO_LABEL,
  EVENTO_INICIO_A_PARTIR,
  formatarPrazo,
} from '@/components/admin/plano-classificacao/plano-classificacao-labels';
import { InfoNote } from '@/components/ui/info-note';

interface Props {
  readonly classeId: string;
  /** Na edição: o que já foi encerrado não segue a versão vigente. */
  readonly isEdicao: boolean;
}

/** No GED: a Temporalidade vigente da Classe escolhida para um Dossiê. Não montar no RED. */
export function TemporalidadeDaClasse({ classeId, isEdicao }: Props) {
  const { data: vigentes, isError } = useTemporalidadesVigentes();

  if (classeId === '') {
    return (
      <InfoNote>
        <p>
          {isEdicao
            ? 'Sem Classe, os prazos de guarda deste Dossiê não contam.'
            : 'Escolha a Classe, obrigatória no GED, para ver os prazos de guarda.'}
        </p>
      </InfoNote>
    );
  }
  if (!vigentes) {
    return (
      <InfoNote>
        <p>{isError ? 'Não foi possível carregar a Temporalidade desta Classe.' : 'Carregando a Temporalidade…'}</p>
      </InfoNote>
    );
  }

  const vigente = vigentes.find((t) => t.classeId === classeId);
  if (!vigente) {
    return (
      <InfoNote>
        <p>Esta Classe ainda não tem Temporalidade: os prazos só contam depois que ela for publicada.</p>
      </InfoNote>
    );
  }

  const linhas = [
    [
      'Fase Corrente',
      `${formatarPrazo(vigente.prazoCorrente, vigente.unidade)}, ${EVENTO_INICIO_A_PARTIR[vigente.eventoInicio]}`,
    ],
    ['Fase Intermediária', formatarPrazo(vigente.prazoIntermediario, vigente.unidade)],
    ['Destinação', DESTINACAO_LABEL[vigente.destinacao]],
  ] as const;

  return (
    <InfoNote>
      <p className="font-medium">Temporalidade da Classe</p>
      <dl className="space-y-1">
        {linhas.map(([nome, valor]) => (
          <div key={nome} className="flex flex-wrap gap-x-1.5">
            <dt className="text-muted-foreground">{nome}:</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground">
        Os documentos deste Dossiê seguem esta Classe.
        {isEdicao && ' O que já foi encerrado mantém a versão fixada no encerramento.'}
      </p>
    </InfoNote>
  );
}
