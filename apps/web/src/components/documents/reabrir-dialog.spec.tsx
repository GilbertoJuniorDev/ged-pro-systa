import { fireEvent, render, screen } from '@testing-library/react';
import { ReabrirDialog } from './reabrir-dialog';

function renderDialog(onConfirm = jest.fn()) {
  render(
    <ReabrirDialog
      title="Reabrir dossiê?"
      description="O dossiê volta a ficar aberto."
      isPending={false}
      onConfirm={onConfirm}
      onCancel={jest.fn()}
    />,
  );
  return onConfirm;
}

describe('ReabrirDialog', () => {
  it('só permite reabrir depois de informado o motivo', () => {
    const onConfirm = renderDialog();

    const reabrir = screen.getByRole('button', { name: 'Reabrir' });
    expect(reabrir).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Motivo da reabertura'), { target: { value: '   ' } });
    expect(reabrir).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Motivo da reabertura'), {
      target: { value: '  Faltou documento  ' },
    });
    fireEvent.click(reabrir);

    expect(onConfirm).toHaveBeenCalledWith('Faltou documento');
  });
});
