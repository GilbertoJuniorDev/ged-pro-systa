import type { DocumentDto } from '@/types';
import { useDepartmentName } from '@/hooks/use-active-department';
import { usePerfil } from '@/hooks/use-perfil';
import { Combobox } from '@/components/ui/combobox';
import { InfoNote } from '@/components/ui/info-note';
import { DepartamentoField } from './departamento-field';

/** Os departamentos em que a pessoa pode protocolar: só para eles um Documento muda. */
export function useDestinosDoDocumento() {
  return (usePerfil().perfil?.departamentos ?? []).filter(({ permissoes }) => permissoes.includes('PROTOCOLAR'));
}

interface Props {
  readonly document: DocumentDto;
  readonly value: string;
  readonly onChange: (departamentoId: string) => void;
  readonly error?: string;
}

/** O departamento de um Documento que já existe: muda só para um em que a pessoa pode protocolar. */
export function DepartamentoDoDocumentoField({ document, value, onChange, error }: Props) {
  const nomeDepartamento = useDepartmentName();
  const destinos = useDestinosDoDocumento();
  const atual = document.departamentoId;
  const nomeAtual = document.departamentoNome ?? nomeDepartamento(atual) ?? '—';

  if (destinos.every(({ id }) => id === atual)) {
    return <DepartamentoField nome={nomeAtual} hint="Só muda para um departamento em que você pode protocolar." />;
  }

  const destino = value === atual ? undefined : destinos.find(({ id }) => id === value);
  const deixaDeVer = document.nivelAcesso === 'RESTRITO' && destino?.permissoes.includes('VISUALIZAR') === false;
  const options = destinos.map(({ id, nome }) => ({ value: id, label: nome }));

  return (
    <div>
      <label htmlFor="classificacao-departamentoId" className="mb-1 block text-sm text-muted-foreground">
        Departamento
      </label>
      <Combobox
        id="classificacao-departamentoId"
        value={value}
        onValueChange={onChange}
        options={
          atual === null || destinos.some(({ id }) => id === atual)
            ? options
            : [{ value: atual, label: nomeAtual }, ...options]
        }
        placeholder="Selecione o departamento"
        error={!!error}
      />
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      {destino && atual !== null && (
        <p className="mt-1 text-xs text-muted-foreground">
          {`O documento sai de ${nomeAtual}: quem o vê e o que se faz nele passam a depender de ${destino.nome}.`}
        </p>
      )}
      {deixaDeVer && (
        <div className="mt-2">
          <InfoNote>
            <p>{`Você não vê os documentos de ${destino.nome}: ao salvar, este deixa de aparecer para você.`}</p>
          </InfoNote>
        </div>
      )}
    </div>
  );
}
