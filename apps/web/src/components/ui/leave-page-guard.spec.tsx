import { act, fireEvent, render, screen } from '@testing-library/react';
import { LeavePageGuard } from './leave-page-guard';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));

/** A Navigation API que o jsdom não tem, com o histórico anterior › esta tela › seguinte. */
class HistoricoFalso extends EventTarget {
  readonly traverseTo = jest.fn((_key: string) => ({ committed: Promise.resolve(), finished: Promise.resolve() }));

  /** O navegador tenta ir a outra entrada do histórico; devolve se deixaram. */
  tentar(key: string): boolean {
    const event = Object.assign(new Event('navigate', { cancelable: true }), {
      navigationType: 'traverse',
      destination: { key },
    });
    let seguiu = true;
    act(() => {
      seguiu = this.dispatchEvent(event);
    });
    return seguiu;
  }
}

let historico: HistoricoFalso;

beforeEach(() => {
  historico = new HistoricoFalso();
  Object.defineProperty(window, 'navigation', { configurable: true, value: historico });
});
afterEach(() => Reflect.deleteProperty(window, 'navigation'));

it.each(['anterior', 'seguinte'])('should go to the %s page the person asked for, once they confirm', (destino) => {
  render(<LeavePageGuard active />);

  expect(historico.tentar(destino)).toBe(false);
  expect(historico.traverseTo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Sair sem salvar' }));

  expect(historico.traverseTo).toHaveBeenCalledTimes(1);
  expect(historico.traverseTo).toHaveBeenCalledWith(destino);
});

it('should stay, and ask again next time, when the person keeps editing', () => {
  render(<LeavePageGuard active />);

  historico.tentar('seguinte');
  fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(historico.traverseTo).not.toHaveBeenCalled();

  expect(historico.tentar('anterior')).toBe(false);
  expect(screen.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeInTheDocument();
});

it('should stop asking when there is nothing to lose any more, and not ask by itself later', () => {
  const { rerender } = render(<LeavePageGuard active title="Sair durante o envio?" />);
  historico.tentar('anterior');
  expect(screen.getByRole('dialog', { name: 'Sair durante o envio?' })).toBeInTheDocument();

  rerender(<LeavePageGuard active={false} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  rerender(<LeavePageGuard active />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(historico.traverseTo).not.toHaveBeenCalled();
});
