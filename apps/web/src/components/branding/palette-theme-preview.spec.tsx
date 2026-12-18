import { render, screen } from '@testing-library/react';
import { DEFAULT_SYSTEM_APPEARANCE } from '@ged/types';
import { PaletteThemePreview } from './palette-theme-preview';

const DEFAULT_PALETTE = {
  primaryColor: DEFAULT_SYSTEM_APPEARANCE.primaryColor,
  secondaryColor: DEFAULT_SYSTEM_APPEARANCE.secondaryColor,
  backgroundColor: DEFAULT_SYSTEM_APPEARANCE.backgroundColor,
};

function themePanel(name: RegExp): HTMLElement {
  return screen.getByRole('group', { name });
}

describe('PaletteThemePreview', () => {
  it('mostra a Paleta nos dois Temas, cada um com seus próprios tokens', () => {
    render(<PaletteThemePreview palette={DEFAULT_PALETTE} />);

    const light = themePanel(/tema claro/i);
    const dark = themePanel(/tema escuro/i);

    // Paleta padrão da Systa: no claro a primária fica intacta; no escuro é clareada.
    expect(light).toHaveClass('light');
    expect(light.style.getPropertyValue('--ged-primary')).toBe('#5b1fa6');
    expect(light.style.getPropertyValue('--ged-background')).toBe('#faf9fd');
    expect(dark).toHaveClass('dark');
    expect(dark.style.getPropertyValue('--ged-primary')).toBe('#b287e8');
    expect(dark.style.getPropertyValue('--ged-background')).toBe('#0e021a');
  });

  it('mostra superfícies, texto, primária, secundária e status', () => {
    render(<PaletteThemePreview palette={DEFAULT_PALETTE} />);

    const light = themePanel(/tema claro/i);
    for (const label of ['Botão primário', 'Secundária', 'Sucesso', 'Atenção', 'Erro', 'Info']) {
      expect(light).toHaveTextContent(label);
    }
  });

  it('acompanha a cor que o admin está escolhendo', () => {
    const { rerender } = render(<PaletteThemePreview palette={DEFAULT_PALETTE} />);

    rerender(<PaletteThemePreview palette={{ ...DEFAULT_PALETTE, primaryColor: '#1d4ed8' }} />);

    expect(themePanel(/tema claro/i).style.getPropertyValue('--ged-primary')).toBe('#1d4ed8');
  });

  // Decisão do usuário (#28): a Paleta padrão aparece como nota neutra — nunca como alerta.
  it('should show the neutral note, not a warning, when the Paleta is the default', () => {
    render(<PaletteThemePreview palette={DEFAULT_PALETTE} />);

    const note = screen.getByRole('status');
    expect(note).toHaveAttribute('data-tone', 'info');
    expect(note).toHaveTextContent(
      'No Tema escuro usamos um tom mais claro da primária para manter a legibilidade.',
    );
  });

  it('should warn when the primary is adjusted to a visibly different color', () => {
    render(<PaletteThemePreview palette={{ ...DEFAULT_PALETTE, primaryColor: '#1e1b4b' }} />);

    const warning = screen.getByRole('status');
    expect(warning).toHaveAttribute('data-tone', 'warning');
    expect(warning).toHaveTextContent(/no Tema escuro/);
  });

  it('pede cores válidas em vez de quebrar com hex incompleto', () => {
    render(<PaletteThemePreview palette={{ ...DEFAULT_PALETTE, primaryColor: '#12' }} />);

    expect(screen.getByText(/informe cores válidas/i)).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
