import { Info, TriangleAlert } from 'lucide-react';
import { deriveSemanticTokens, isHexColor, type Palette } from '@ged/utils';
import { lowContrastWarnings } from '@/lib/palette-contrast';

interface ContrastNoticeProps {
  /** Paleta em edição. */
  readonly palette: Palette;
  /** A Aparência também é vista no Tema escuro (a do Portal, não). */
  readonly darkTheme: boolean;
}

/**
 * Avisa, sem impedir de salvar, das cores com contraste abaixo de 4,5:1, com a razão. A derivação
 * já ajusta o tom onde há texto (ADR 0002). Sem nada a avisar, um ajuste no Tema escuro é só uma
 * nota: acontece com quase toda Paleta, inclusive a da Systa.
 */
export function ContrastNotice({ palette, darkTheme }: ContrastNoticeProps) {
  // O admin ainda está digitando: o campo mostra o erro.
  if (!Object.values(palette).every(isHexColor)) return null;

  const warnings = lowContrastWarnings(palette, darkTheme);
  if (warnings.length > 0) {
    return (
      <div
        role="status"
        data-tone="warning"
        className="flex gap-2 rounded-control border border-warning/40 px-3 py-2 text-sm text-foreground"
      >
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="space-y-1">
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
          <p className="text-muted-foreground">
            Onde há texto, usamos um tom ajustado dessa cor para manter a leitura. Você pode salvar
            mesmo assim.
          </p>
        </div>
      </div>
    );
  }

  if (!darkTheme || !deriveSemanticTokens(palette, 'dark').primaryAdjusted) return null;
  return (
    <div role="status" data-tone="info" className="flex gap-2 text-sm text-muted-foreground">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>No Tema escuro usamos um tom mais claro da primária para manter a legibilidade.</p>
    </div>
  );
}
