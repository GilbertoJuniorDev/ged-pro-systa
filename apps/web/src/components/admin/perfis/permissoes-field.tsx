'use client';

import { useId } from 'react';
import { ESCOPO, permissoesVisiveis, type CodigoPermissao, type Escopo } from '@ged/types';
import { Checkbox } from '@/components/ui/checkbox';
import { useModoUso } from '@/hooks/use-modo-uso';
import { alternar } from './editar-perfis';

interface Props {
  readonly escopo: Escopo;
  readonly value: readonly CodigoPermissao[];
  readonly onChange: (permissoes: CodigoPermissao[]) => void;
  /** As que quem está conectado não põe em perfil nenhum. */
  readonly queFaltam: readonly CodigoPermissao[];
}

/** As permissões de um perfil. As que o Modo de uso não mostra continuam em `value`, sem caixa. */
export function PermissoesField({ escopo, value, onChange, queFaltam }: Props) {
  const id = useId();
  const { modoUso } = useModoUso();
  const onde = escopo === ESCOPO.DEPARTAMENTO ? ' em todos os departamentos' : '';

  return (
    <ul className="divide-y divide-border rounded-control border border-border">
      {permissoesVisiveis(escopo, modoUso).map(({ codigo, rotulo, descricao }) => {
        const falta = queFaltam.includes(codigo);
        const disabled = codigo === 'VISUALIZAR' || falta;
        const campo = `${id}-${codigo}`;
        return (
          <li key={codigo} className="group flex gap-3 p-3">
            <Checkbox
              id={campo}
              className="mt-0.5"
              checked={value.includes(codigo)}
              disabled={disabled}
              aria-describedby={`${campo}-descricao`}
              onChange={() => onChange(alternar(value, codigo))}
            />
            <div className="min-w-0 text-sm">
              <label
                htmlFor={campo}
                className={`block font-medium text-foreground ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
              >
                {rotulo}
              </label>
              <p id={`${campo}-descricao`} className="text-xs text-muted-foreground">
                {descricao}
                {falta && <span className="block text-foreground">Você não tem esta permissão{onde}.</span>}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
