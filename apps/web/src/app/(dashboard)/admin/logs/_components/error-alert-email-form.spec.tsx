import { fireEvent, render, screen } from '@testing-library/react';
import { useSystemSetting, useUpdateSystemSetting } from '@/hooks/use-system-settings';
import { ErrorAlertEmailForm } from './error-alert-email-form';

jest.mock('@/hooks/use-system-settings', () => ({
  useSystemSetting: jest.fn(),
  useUpdateSystemSetting: jest.fn(),
}));

const mutate = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  const setting = { key: 'error_alert_email', value: 'ti@empresa.com' };
  (useSystemSetting as jest.Mock).mockReturnValue({ data: setting, isLoading: false });
  (useUpdateSystemSetting as jest.Mock).mockReturnValue({ mutate, isPending: false });
});

describe('ErrorAlertEmailForm', () => {
  it.each([
    [' novo@empresa.com ', 'novo@empresa.com'],
    ['', null],
  ])('should save %j as %j', (typed, saved) => {
    render(<ErrorAlertEmailForm />);
    const field = screen.getByLabelText('E-mail para alertas críticos');
    expect(field).toHaveValue('ti@empresa.com');

    fireEvent.change(field, { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(mutate).toHaveBeenCalledWith(saved);
  });
});
