'use client';

import type { FaltaPorPerfil, PerfilDto } from '@ged/types';
import { Combobox } from '@/components/ui/combobox';
import { useModoUso } from '@/hooks/use-modo-uso';
import { motivoDaFalta, resumoDoPerfil } from './perfis-escolhidos';

interface Props {
  readonly id: string;
  readonly label: string;
  /** O nome de não ter perfil ali. */
  readonly semPerfil: string;
  /** Os do lugar: da empresa ou do departamento. */
  readonly perfis: readonly PerfilDto[];
  readonly falta: FaltaPorPerfil;
  readonly value: string | null;
  /** O que a pessoa tem gravado: se não pode ser retirado, o campo não muda. */
  readonly atual: string | null;
  readonly disabled: boolean;
  readonly onChange: (perfilId: string | null) => void;
}

/** O perfil de uma pessoa em um lugar, com o resumo do que ele permite. */
export function PerfilField({ id, label, semPerfil, perfis, falta, value, atual, disabled, onChange }: Props) {
  const { modoUso } = useModoUso();
  const escolhido = perfis.find((perfil) => perfil.id === value);
  const faltaDoAtual = atual === null ? undefined : falta[atual];

  return (
    <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
      <label htmlFor={id} className="self-center text-sm font-medium text-foreground wrap-anywhere">
        {label}
      </label>
      <Combobox
        id={id}
        value={value ?? ''}
        onValueChange={(perfilId) => onChange(perfilId === '' ? null : perfilId)}
        disabled={disabled || faltaDoAtual !== undefined}
        options={[
          { value: '', label: semPerfil },
          ...perfis.map((perfil) => ({
            value: perfil.id,
            label: perfil.nome,
            disabledReason: falta[perfil.id] && motivoDaFalta(falta[perfil.id], modoUso),
          })),
        ]}
      />
      {escolhido && (
        <p className="text-xs text-muted-foreground sm:col-span-2">{resumoDoPerfil(escolhido, modoUso)}</p>
      )}
      {faltaDoAtual && !disabled && (
        <p className="text-xs text-foreground sm:col-span-2">
          Só muda este perfil quem tem as permissões dele. {motivoDaFalta(faltaDoAtual, modoUso)}
        </p>
      )}
    </div>
  );
}
