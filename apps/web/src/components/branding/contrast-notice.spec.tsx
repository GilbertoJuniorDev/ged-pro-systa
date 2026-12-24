import { render, screen } from '@testing-library/react';
import { DEFAULT_PALETTE } from '@ged/types';
import type { Palette } from '@ged/utils';
import { ContrastNotice } from './contrast-notice';

function renderNotice(colors: Partial<Palette>, darkTheme = true) {
  return render(<ContrastNotice palette={{ ...DEFAULT_PALETTE, ...colors }} darkTheme={darkTheme} />);
}

describe('ContrastNotice', () => {
  // Exemplo da especificação (AP-04).
  it('avisa com a razão de contraste quando o texto branco não se lê sobre a cor', () => {
    renderNotice({ secondaryColor: '#F5C2E0' });

    const notice = screen.getByRole('status');
    expect(notice).toHaveAttribute('data-tone', 'warning');
    expect(notice).toHaveTextContent(
      'O texto branco sobre a cor secundária (#F5C2E0) tem contraste 1,5:1; o mínimo recomendado é 4,5:1.',
    );
    expect(notice).toHaveTextContent(/pode salvar mesmo assim/i);
  });

  it('avisa sobre cada cor difícil de ler', () => {
    renderNotice({ primaryColor: '#facc15', secondaryColor: '#ffffff' });

    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent(/cor primária \(#facc15\) tem contraste 1,5:1/);
    expect(notice).toHaveTextContent(/cor secundária \(#ffffff\) tem contraste 1,0:1/);
  });

  it('não arredonda para o mínimo uma razão que não o atinge', () => {
    // Branco sobre #777777: 4,48:1.
    renderNotice({ primaryColor: '#777777' });

    expect(screen.getByRole('status')).toHaveTextContent('tem contraste 4,4:1');
  });

  it('avisa sobre a primária que quase some no Tema escuro, só onde esse Tema existe', () => {
    const { unmount } = renderNotice({ primaryColor: '#1e1b4b' });
    expect(screen.getByRole('status')).toHaveTextContent(
      /cor primária \(#1e1b4b\) sobre o fundo do Tema escuro tem contraste 1,\d:1/,
    );
    unmount();

    renderNotice({ primaryColor: '#1e1b4b' }, false);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  // Decisão do usuário (#28): a Paleta padrão aparece como nota neutra, nunca como alerta.
  it('mostra só uma nota neutra com a Paleta padrão', () => {
    renderNotice({});

    const note = screen.getByRole('status');
    expect(note).toHaveAttribute('data-tone', 'info');
    expect(note).toHaveTextContent(
      'No Tema escuro usamos um tom mais claro da primária para manter a legibilidade.',
    );
  });

  it('não mostra nada enquanto o admin digita uma cor', () => {
    renderNotice({ primaryColor: '#12' });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
