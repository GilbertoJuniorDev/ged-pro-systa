import { fireEvent, render, screen } from '@testing-library/react';
import { DatePicker } from './date-picker';

it('should reach a distant year through the years view and choose a day', () => {
  const onChange = jest.fn();
  render(<DatePicker id="data" value="" onChange={onChange} placeholder="DD/MM/AAAA" />);

  fireEvent.click(screen.getByText('DD/MM/AAAA'));
  const alternar = screen.getByLabelText('Alternar visualização do calendário');
  fireEvent.click(alternar); // dias -> meses
  fireEvent.click(alternar); // meses -> anos
  // As faixas de anos partem do ano atual: volta até 1990 aparecer.
  for (let vez = 0; vez < 30 && !screen.queryByRole('button', { name: '1990' }); vez += 1) {
    fireEvent.click(screen.getByLabelText('Anterior'));
  }
  fireEvent.click(screen.getByRole('button', { name: '1990' }));
  fireEvent.click(screen.getByRole('button', { name: 'Mai' }));
  fireEvent.click(screen.getByRole('button', { name: '15' }));

  expect(onChange).toHaveBeenLastCalledWith('1990-05-15');
});
