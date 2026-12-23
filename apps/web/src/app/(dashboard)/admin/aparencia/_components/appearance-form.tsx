'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { PRODUCT_NAME } from '@ged/types';
import { PaletteThemePreview } from '@/components/branding/palette-theme-preview';
import { LeavePageGuard } from '@/components/ui/leave-page-guard';
import { useSaveAppearance, type AdminAppearance, type SaveOutcome } from '@/hooks/use-appearance';
import { useCompany } from '@/hooks/use-company';
import { useLogoChanges } from '@/hooks/use-logo-changes';
import type { LogoScope } from '@/lib/appearance';
import type { LogoBackground } from '@/types';
import {
  appearanceSchema,
  effectivePalette,
  toFormValues,
  toSettings,
  type AppearanceValues,
} from './appearance-schema';
import { LogoField } from './logo-field';
import { BACKGROUNDS, logosInForm } from './logos';
import { PaletteSection } from './palette-section';
import { PortalTextsSection } from './portal-texts-section';
import { SaveBar } from './save-bar';

const LOGO_HINT: Readonly<Record<LogoScope, Readonly<Record<LogoBackground, string>>>> = {
  system: { light: 'Tela de login no Tema claro.', dark: 'Barra lateral e tela de login no Tema escuro.' },
  portal: { light: 'Cabeçalho do Portal.', dark: 'Só em áreas de fundo escuro. Hoje o Portal é todo claro.' },
};

interface Props {
  readonly scope: LogoScope;
  readonly saved: AdminAppearance;
}

/** Uma aba de Aparência: um formulário e um só botão de salvar. */
export function AppearanceForm({ scope, saved }: Props) {
  const save = useSaveAppearance(scope);
  const { data: company } = useCompany();
  const logos = useLogoChanges();
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);

  const resolver = useMemo(() => zodResolver(appearanceSchema(scope)), [scope]);
  const { control, register, handleSubmit, watch, reset, formState } = useForm<AppearanceValues>({
    resolver,
    defaultValues: toFormValues(saved),
  });
  const settingsDirty = formState.isDirty;
  const isDirty = settingsDirty || logos.isDirty;

  // Acompanha o que está salvo, sem nunca apagar o que está sendo editado.
  useEffect(() => {
    if (!settingsDirty) reset(toFormValues(saved));
  }, [saved, settingsDirty, reset]);

  const values = watch();
  const palette = effectivePalette(values);
  const { own, shown } = logosInForm(scope, saved, logos);

  async function onSubmit(submitted: AppearanceValues): Promise<void> {
    setOutcome(null);
    const result = await save.mutateAsync({
      ...(settingsDirty && { settings: toSettings(scope, submitted, saved) }),
      logos: logos.changes,
    });
    if (result.saved.includes('settings')) reset(submitted);
    logos.discard(BACKGROUNDS.filter((background) => result.saved.includes(background)));

    if (result.failed.length === 0) {
      toast.success(scope === 'system' ? 'Aparência do Sistema salva.' : 'Aparência do Portal salva.');
    } else {
      setOutcome(result);
    }
  }

  return (
    <div className="grid max-w-5xl grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_320px]">
      <LeavePageGuard active={isDirty} />
      <form
        noValidate
        aria-label={scope === 'system' ? 'Aparência do Sistema' : 'Aparência do Portal'}
        onSubmit={handleSubmit(onSubmit)}
        className="min-w-0 rounded-card border border-border bg-surface p-4 shadow-sm sm:p-6"
      >
        <fieldset disabled={save.isPending} className="min-w-0 space-y-6">
          <PaletteSection
            control={control}
            useDefaultTheme={values.useDefaultTheme}
            palette={palette}
            darkTheme={scope === 'system'}
          />
          {scope === 'portal' && <PortalTextsSection register={register} errors={formState.errors} />}

          <section aria-labelledby="aparencia-logos" className="space-y-4 border-t border-border pt-6">
            <div>
              <h3 id="aparencia-logos" className="text-base font-semibold text-foreground">
                Logos
              </h3>
              <p className="text-sm text-muted-foreground">
                PNG ou WebP, até 2 MB. Se você enviar só um, ele vale para os dois fundos.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {BACKGROUNDS.map((background) => (
                <LogoField
                  key={background}
                  background={background}
                  hint={LOGO_HINT[scope][background]}
                  ownUrl={own[background]}
                  shownUrl={shown[background]}
                  pending={logos.changes[background]}
                  onChange={(file) => logos.change(background, file)}
                  onDiscard={() => logos.discard([background])}
                />
              ))}
            </div>
          </section>

          <SaveBar scope={scope} isDirty={isDirty} isPending={save.isPending} outcome={outcome} />
        </fieldset>
      </form>

      <section
        aria-labelledby="aparencia-previa"
        className="min-w-0 rounded-card border border-border bg-surface p-4 shadow-sm"
      >
        <h3 id="aparencia-previa" className="mb-3 text-sm font-semibold text-foreground">
          Pré-visualização
        </h3>
        <PaletteThemePreview
          palette={palette}
          name={company?.nomeFantasia || company?.razaoSocial || PRODUCT_NAME}
          logos={shown}
          withSidebar={scope === 'system'}
        />
        {scope === 'portal' && (
          <p className="mt-3 text-sm text-muted-foreground">Hoje o Portal abre sempre no Tema claro.</p>
        )}
      </section>
    </div>
  );
}
