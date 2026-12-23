import { fireEvent, render, screen } from '@testing-library/react';
import { BRAND_FILES } from '@/lib/brand-files';
import { Logo } from './logo';

// Em produção o logo sempre aponta para a API por URL absoluta (o binário não é servido
// pelo Next). Sem isto o teste exercitaria o caminho degradado de URL relativa, que só
// ocorre quando a env var falta — e next/image trata esse caso como imagem local.
process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3333';

const mockSystem = jest.fn();
const mockPortal = jest.fn();

jest.mock('@/hooks/use-public-appearance', () => ({
  usePublicSystemAppearance: (enabled: boolean) => mockSystem(enabled),
  usePublicPortalAppearance: (enabled: boolean) => mockPortal(enabled),
}));

/** Arquivos da marca padrão na tela, na ordem: fundo claro, fundo escuro. */
function brandSources(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('img[src^="/brand/"]')].map((img) => img.getAttribute('src'));
}

describe('Logo', () => {
  afterEach(() => jest.restoreAllMocks());

  beforeEach(() => {
    mockSystem.mockReset().mockReturnValue({ data: undefined });
    mockPortal.mockReset().mockReturnValue({ data: undefined });
  });

  it('usa a marca embutida quando não há logo configurado', () => {
    const { container } = render(<Logo scope="system" />);

    expect(brandSources(container)).toEqual(['/brand/isotipo.png', '/brand/isotipo-branco.png']);
    expect(screen.getByText('Systa GED Pro')).toBeInTheDocument();
  });

  it('com logotipo oficial completo, mostra o arquivo no lugar do nome em texto', () => {
    const { light, dark } = BRAND_FILES;
    jest.replaceProperty(light, 'lockup', { src: '/brand/logotipo-claro.svg', width: 160, height: 40 });
    jest.replaceProperty(dark, 'lockup', { src: '/brand/logotipo-escuro.svg', width: 160, height: 40 });

    const { container } = render(<Logo scope="system" />);

    expect(brandSources(container)).toEqual([
      '/brand/logotipo-claro.svg',
      '/brand/logotipo-escuro.svg',
    ]);
    expect(screen.queryByText('Systa GED Pro')).not.toBeInTheDocument();
    expect(screen.getAllByAltText('Systa GED Pro')).toHaveLength(2);
  });

  it('o Logo do assinante prevalece sobre a marca embutida', () => {
    mockSystem.mockReturnValue({ data: { hasLogo: true, logoVersion: 1 } });

    const { container } = render(<Logo scope="system" />);

    expect(brandSources(container)).toEqual([]);
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      expect.stringContaining('/public/appearance/system/logo'),
    );
  });

  it('com os dois Logos, cada um fica no seu fundo', () => {
    mockSystem.mockReturnValue({
      data: { hasLogo: true, hasLightLogo: true, hasDarkLogo: true, logoVersion: 5 },
    });

    const { container } = render(<Logo scope="system" />);

    // Como na marca padrão, as duas versões vão no HTML e o CSS mostra a do Tema do trecho.
    const src = (visibility: string) => container.querySelector(`.${visibility} img`)?.getAttribute('src');
    expect(src('on-light-only')).toMatch(/\/public\/appearance\/system\/logo\?v=5&background=light$/);
    expect(src('on-dark-only')).toMatch(/\/public\/appearance\/system\/logo\?v=5&background=dark$/);
    expect(brandSources(container)).toEqual([]);
  });

  it.each([
    ['claro', { hasLightLogo: true, hasDarkLogo: false }],
    ['escuro', { hasLightLogo: false, hasDarkLogo: true }],
  ])('com só o Logo de fundo %s, ele aparece nos dois fundos', (_fundo, logos) => {
    mockSystem.mockReturnValue({ data: { hasLogo: true, ...logos, logoVersion: 1 } });

    const { container } = render(<Logo scope="system" />);

    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(container.querySelector('.on-light-only, .on-dark-only')).toBeNull();
  });

  it('busca só o escopo exibido — o outro fica desabilitado', () => {
    render(<Logo scope="portal" />);

    expect(mockSystem).toHaveBeenCalledWith(false);
    expect(mockPortal).toHaveBeenCalledWith(true);
  });

  it('inclui o logoVersion na URL para invalidar o cache imutável da API', () => {
    mockSystem.mockReturnValue({ data: { hasLogo: true, logoVersion: 7 } });

    render(<Logo scope="system" />);

    expect(screen.getByRole('img')).toHaveAttribute('src', expect.stringContaining('v=7'));
  });

  // O binário do logo é servido com `Cache-Control: immutable, max-age=1 ano`, então o
  // `?v=` é a única coisa que faz o browser buscar a imagem nova depois de um upload.
  it('aponta para a rota pública do escopo pedido', () => {
    mockPortal.mockReturnValue({ data: { hasLogo: true, logoVersion: 1 } });

    render(<Logo scope="portal" />);

    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      expect.stringContaining('/public/appearance/portal/logo'),
    );
  });

  // Regressão: com a otimização ligada, o servidor Next tentava buscar
  // NEXT_PUBLIC_API_URL (http://localhost:3333) de dentro do próprio container e o logo
  // nunca carregava em Docker. `unoptimized` faz o src sair intacto para o browser.
  it('serve o binário direto, sem passar pelo otimizador do Next', () => {
    mockSystem.mockReturnValue({ data: { hasLogo: true, logoVersion: 3 } });

    render(<Logo scope="system" />);

    expect(screen.getByRole('img').getAttribute('src')).not.toContain('/_next/image');
  });

  // Regressão: o navegador bloqueava o Logo (CORP same-origin na API) e o fallback
  // silencioso escondia a falha — o sintoma era só "a logo não está sendo usada".
  it('em erro de carregamento mostra a marca padrão e avisa no console', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockSystem.mockReturnValue({ data: { hasLogo: true, logoVersion: 2 } });

    const { container } = render(<Logo scope="system" />);
    fireEvent.error(screen.getByRole('img'));

    expect(brandSources(container)).toEqual(['/brand/isotipo.png', '/brand/isotipo-branco.png']);
    expect(screen.getByText('Systa GED Pro')).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('/public/appearance/system/logo'));
    warn.mockRestore();
  });
});
