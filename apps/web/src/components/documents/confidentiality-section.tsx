'use client';

import { Lock } from 'lucide-react';
import { NIVEL_ACESSO, isNivelAcesso, type NivelAcesso } from '@/types';
import type { DepartamentoAdicionalDto } from '@ged/types';
import { useAuth } from '@/hooks/use-auth';
import { useOpcoesDeAcesso } from '@/hooks/use-documents';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { DepartamentosAdicionaisField } from './departamentos-adicionais-field';
import type { FundamentoValue } from './fundamento';
import { FundamentoField } from './fundamento-field';
import { PessoasLiberadasField, type Autor } from './pessoas-liberadas-field';
import { PublicoFields } from './publico-fields';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ConfidentialitySectionValue extends FundamentoValue {
  nivelAcesso: NivelAcesso;
  departamentosAdicionais: DepartamentoAdicionalDto[];
  accessUserIds: string[];
  exigeCadastro: boolean;
  destaque: boolean;
}

export interface ConfidentialitySectionProps {
  readonly value: ConfidentialitySectionValue;
  readonly onChange: (value: ConfidentialitySectionValue) => void;
  readonly canManage: boolean;
  /** O departamento do Documento; nulo se não tem nenhum. */
  readonly departamentoId: string | null;
  /** Quem protocolou, num Documento que já existe. */
  readonly autor?: Autor;
  readonly errors?: { nivelAcesso?: string; accessUserIds?: string; fundamento?: string; fundamentoTexto?: string };
}

// ─── Constants ───────────────────────────────────────────────────────────────

const LEVEL_OPTIONS: readonly ComboboxOption[] = [
  { value: NIVEL_ACESSO.PUBLICO, label: 'Público' },
  { value: NIVEL_ACESSO.RESTRITO, label: 'Restrito' },
  { value: NIVEL_ACESSO.SIGILOSO, label: 'Sigiloso' },
];

// ─── Component ───────────────────────────────────────────────────────────────

export function ConfidentialitySection({
  value,
  onChange,
  canManage,
  departamentoId,
  autor,
  errors,
}: ConfidentialitySectionProps) {
  const { user } = useAuth();
  const opcoes = useOpcoesDeAcesso(departamentoId, canManage);

  const isPublico = value.nivelAcesso === NIVEL_ACESSO.PUBLICO;
  const isRestrito = value.nivelAcesso === NIVEL_ACESSO.RESTRITO;
  const isSigiloso = value.nivelAcesso === NIVEL_ACESSO.SIGILOSO;

  // Trocar de nível zera as liberações do anterior e o que é só do Público, como faz a API. O Sigiloso
  // já nasce com quem não pode ficar de fora por engano: quem o está fechando, se o perfil não o abre para
  // ele, e quem o protocolou.
  function handleLevelChange(next: string) {
    if (!isNivelAcesso(next)) return;
    const staysPublico = next === NIVEL_ACESSO.PUBLICO;
    const autorAtivo = opcoes.data?.pessoas.some(({ id }) => id === autor?.id) ?? true;
    const euAbro = opcoes.data?.abremSigilosos.some(({ id }) => id === user?.id) ?? false;
    const incluidos = [user?.id, autorAtivo ? autor?.id : undefined]
      .filter((id): id is string => !!id)
      .filter((id) => !(euAbro && id === user?.id));
    onChange({
      ...value,
      nivelAcesso: next,
      departamentosAdicionais: [],
      accessUserIds: next === NIVEL_ACESSO.SIGILOSO ? [...new Set(incluidos)] : [],
      exigeCadastro: staysPublico ? value.exigeCadastro : false,
      destaque: staysPublico ? value.destaque : false,
    });
  }

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <label className="mb-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          Nível de acesso
          {!canManage && <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
        </label>
        <Combobox
          value={value.nivelAcesso}
          onValueChange={handleLevelChange}
          options={LEVEL_OPTIONS}
          placeholder="Selecione o nível de acesso"
          // Só com as opções se sabe quem já abre os Sigilosos.
          disabled={!canManage || opcoes.isPending}
          error={canManage && !!errors?.nivelAcesso}
        />
        {canManage && errors?.nivelAcesso && (
          <p className="mt-1 text-xs text-danger">{errors.nivelAcesso}</p>
        )}
        {canManage && !errors?.nivelAcesso && (
          <p className="mt-1 text-xs text-muted-foreground">Padrão: Restrito.</p>
        )}
        {!canManage && (
          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Só quem pode gerenciar o nível de acesso escolhe outro.</span>
          </p>
        )}
      </div>

      {/* Também para quem não escolhe o nível: o documento nasce Restrito, e o porquê é de quem o protocola. */}
      {!isPublico && (
        <FundamentoField
          value={value}
          onChange={(fundamento) => onChange({ ...value, ...fundamento })}
          errors={errors}
        />
      )}

      {/* Um usuário sem a permissão GERENCIAR_NIVEL_ACESSO nunca vê os
          controles de departamento/usuário abaixo — não só desabilitados, ausentes. */}
      {canManage && (
        <div className="animate-dropdown-in space-y-4 rounded-lg border border-border bg-foreground/5 p-4">
          {isPublico && (
            <PublicoFields
              value={{ exigeCadastro: value.exigeCadastro, destaque: value.destaque }}
              onChange={(noPortal) => onChange({ ...value, ...noPortal })}
            />
          )}
          {isRestrito && (
            <DepartamentosAdicionaisField
              departamentoId={departamentoId}
              departamentos={opcoes.data?.departamentos}
              values={value.departamentosAdicionais}
              onChange={(departamentosAdicionais) => onChange({ ...value, departamentosAdicionais })}
              explicacao="Leitura: ver e baixar. Edição: também o que o perfil da pessoa nesse departamento permite, menos excluir, mudar o nível de acesso e mudar os departamentos."
            />
          )}
          {isSigiloso && (
            <PessoasLiberadasField
              opcoes={opcoes.data}
              autor={autor}
              values={value.accessUserIds}
              onChange={(accessUserIds) => onChange({ ...value, accessUserIds })}
              error={errors?.accessUserIds}
            />
          )}
          {!isPublico && opcoes.isError && (
            <p className="text-xs text-danger">Não foi possível carregar as opções. Abra esta tela de novo.</p>
          )}
        </div>
      )}
    </div>
  );
}
