'use client';

import { SUPORTE_ARQUIVO, type ResponsavelArquivoDto, type SuporteArquivo } from '@/types';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { useEnderecamentos } from '@/hooks/use-enderecamento';
import { useResponsaveisArquivo } from '@/hooks/use-arquivos';
import { opcoesDeLocal, SUPORTE_ARQUIVO_LABEL } from '@/lib/enderecamento';

const LABEL_CLASS = 'mb-1 block text-sm text-muted-foreground';

const SUPORTE_OPTIONS: readonly ComboboxOption[] = Object.values(SUPORTE_ARQUIVO).map((value) => ({
  value,
  label: SUPORTE_ARQUIVO_LABEL[value],
}));

function isSuporte(value: string): value is SuporteArquivo {
  return Object.values<string>(SUPORTE_ARQUIVO).includes(value);
}

// Valor do formulário: string vazia = sem local / sem responsável.
export interface GuardaDoArquivo {
  readonly enderecamentoId: string;
  readonly suporte: SuporteArquivo;
  readonly responsavelId: string;
  readonly dataAbertura: string;
}

interface Props {
  readonly value: GuardaDoArquivo;
  readonly onChange: (value: GuardaDoArquivo) => void;
  // Responsável já gravado: pode não estar entre as opções (outro departamento).
  readonly responsavelAtual?: ResponsavelArquivoDto | null;
}

/** Onde o Arquivo está guardado, em que suporte, quem responde por ele e desde quando. */
export function ArquivoGuardaFields({ value, onChange, responsavelAtual = null }: Props) {
  const { data: locais } = useEnderecamentos();
  const { data: responsaveis } = useResponsaveisArquivo();

  const localOptions: ComboboxOption[] = [
    { value: '', label: 'Sem local' },
    ...opcoesDeLocal(locais ?? []),
  ];
  const responsavelOptions: ComboboxOption[] = [
    { value: '', label: 'Sem responsável' },
    ...[
      ...(responsaveis ?? []),
      ...(responsavelAtual && !(responsaveis ?? []).some((r) => r.id === responsavelAtual.id)
        ? [responsavelAtual]
        : []),
    ].map((r) => ({ value: r.id, label: r.nome })),
  ];

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-border p-3">
      <legend className="px-1 text-xs font-medium text-muted-foreground">Guarda</legend>
      <div>
        <label className={LABEL_CLASS} htmlFor="arquivo-enderecamento">
          Localização física
        </label>
        <Combobox
          id="arquivo-enderecamento"
          value={value.enderecamentoId}
          onValueChange={(enderecamentoId) => onChange({ ...value, enderecamentoId })}
          options={localOptions}
          placeholder="Selecionar local do Endereçamento…"
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className={LABEL_CLASS} htmlFor="arquivo-suporte">
            Suporte
          </label>
          <Combobox
            id="arquivo-suporte"
            value={value.suporte}
            onValueChange={(suporte) => {
              if (isSuporte(suporte)) onChange({ ...value, suporte });
            }}
            options={SUPORTE_OPTIONS}
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor="arquivo-data-abertura">
            Data de abertura
          </label>
          <DatePicker
            id="arquivo-data-abertura"
            value={value.dataAbertura}
            onChange={(dataAbertura) => onChange({ ...value, dataAbertura })}
          />
        </div>
      </div>
      <div>
        <label className={LABEL_CLASS} htmlFor="arquivo-responsavel">
          Responsável
        </label>
        <Combobox
          id="arquivo-responsavel"
          value={value.responsavelId}
          onValueChange={(responsavelId) => onChange({ ...value, responsavelId })}
          options={responsavelOptions}
          placeholder="Selecionar responsável…"
        />
      </div>
    </fieldset>
  );
}

// Data local de hoje (YYYY-MM-DD), padrão da data de abertura.
export function hojeLocal(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

export function vazioParaNull(value: string): string | null {
  return value === '' ? null : value;
}

export function guardaMudou(atual: GuardaDoArquivo, inicial: GuardaDoArquivo): boolean {
  return (
    atual.enderecamentoId !== inicial.enderecamentoId ||
    atual.suporte !== inicial.suporte ||
    atual.responsavelId !== inicial.responsavelId ||
    atual.dataAbertura !== inicial.dataAbertura
  );
}
