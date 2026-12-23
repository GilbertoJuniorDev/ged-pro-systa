import { Controller, type Control } from 'react-hook-form';
import { DEFAULT_PALETTE } from '@ged/types';
import type { Palette } from '@ged/utils';
import { ColorField } from '@/components/branding/color-field';
import { ContrastNotice } from '@/components/branding/contrast-notice';
import { Checkbox } from '@/components/ui/checkbox';
import { PALETTE_FIELDS, type AppearanceValues } from './appearance-schema';

interface Props {
  readonly control: Control<AppearanceValues>;
  readonly useDefaultTheme: boolean;
  /** A Paleta que vale agora, para o aviso de contraste. */
  readonly palette: Palette;
  /** A Aparência também é vista no Tema escuro. */
  readonly darkTheme: boolean;
}

export function PaletteSection({ control, useDefaultTheme, palette, darkTheme }: Props) {
  return (
    <section aria-labelledby="aparencia-cores" className="space-y-4">
      <h3 id="aparencia-cores" className="text-base font-semibold text-foreground">
        Paleta de cores
      </h3>

      <Controller
        name="useDefaultTheme"
        control={control}
        render={({ field }) => (
          <label className="flex min-h-11 cursor-pointer select-none items-center gap-2">
            <Checkbox checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />
            <span className="text-sm text-foreground">Usar as cores padrão da Systa</span>
          </label>
        )}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        {PALETTE_FIELDS.map(({ name, label }) => (
          <Controller
            key={name}
            name={name}
            control={control}
            render={({ field, fieldState }) => (
              <ColorField
                label={label}
                value={useDefaultTheme ? DEFAULT_PALETTE[name] : field.value}
                onChange={field.onChange}
                error={useDefaultTheme ? undefined : fieldState.error?.message}
                disabled={useDefaultTheme}
              />
            )}
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {useDefaultTheme
          ? 'Desmarque para usar as cores da sua empresa.'
          : 'Escolha uma cor por campo: as variações são calculadas a partir dela.'}
      </p>

      <ContrastNotice palette={palette} darkTheme={darkTheme} />
    </section>
  );
}
