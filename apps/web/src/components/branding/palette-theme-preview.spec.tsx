import { render, screen } from '@testing-library/react';
import { DEFAULT_SYSTEM_APPEARANCE } from '@ged/types';
import { PaletteThemePreview } from './palette-theme-preview';

const DEFAULT_PALETTE = {
  primaryColor: DEFAULT_SYSTEM_APPEARANCE.primaryColor,
  secondaryColor: DEFAULT_SYSTEM_APPEARANCE.secondaryColor,
  backgroundColor: DEFAULT_SYSTEM_APPEARANCE.backgroundColor,
};

const PROPS = {
  palette: DEFAULT_PALETTE,
  name: 'Empresa Exemplo Ltda.',
  logos: { light: null, dark: null },
  withSidebar: true,
};

function themePanel(name: RegExp): HTMLElement {
  return screen.getByRole('group', { name });
}

describe('PaletteThemePreview', () => {
  it('mostra a Paleta nos dois Temas, cada um com seus próprios tokens', () => {
    render(<PaletteThemePreview {...PROPS} />);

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
    render(<PaletteThemePreview {...PROPS} />);

    const light = themePanel(/tema claro/i);
    for (const label of ['Botão primário', 'Secundária', 'Sucesso', 'Atenção', 'Erro', 'Info']) {
      expect(light).toHaveTextContent(label);
    }
  });

  it('acompanha a cor que o admin está escolhendo', () => {
    const { rerender } = render(<PaletteThemePreview {...PROPS} />);

    rerender(<PaletteThemePreview {...PROPS} palette={{ ...DEFAULT_PALETTE, primaryColor: '#1d4ed8' }} />);

    expect(themePanel(/tema claro/i).style.getPropertyValue('--ged-primary')).toBe('#1d4ed8');
  });

  it('mostra o nome e o Logo do assinante, cada Logo no seu fundo', () => {
    render(<PaletteThemePreview {...PROPS} logos={{ light: 'blob:claro', dark: 'blob:escuro' }} />);

    const logosIn = (name: RegExp) =>
      [...themePanel(name).querySelectorAll('img')].map((img) => img.getAttribute('src'));
    // A barra lateral é escura também no Tema claro.
    expect(logosIn(/tema claro/i)).toEqual(['blob:escuro', 'blob:claro']);
    expect(logosIn(/tema escuro/i)).toEqual(['blob:escuro', 'blob:escuro']);
    expect(themePanel(/tema claro/i)).toHaveTextContent('Empresa Exemplo Ltda.');
    expect(screen.queryByText(/Systa GED Pro/)).not.toBeInTheDocument();
  });

  it('sem Logo, mostra a marca padrão; sem barra lateral, não a desenha', () => {
    render(<PaletteThemePreview {...PROPS} withSidebar={false} />);

    expect(themePanel(/tema claro/i).querySelector('img')).toHaveAttribute('src', '/brand/isotipo.png');
    expect(screen.queryByText('Barra lateral')).not.toBeInTheDocument();
  });

  it('pede cores válidas em vez de quebrar com hex incompleto', () => {
    render(<PaletteThemePreview {...PROPS} palette={{ ...DEFAULT_PALETTE, primaryColor: '#12' }} />);

    expect(screen.getByText(/informe cores válidas/i)).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
