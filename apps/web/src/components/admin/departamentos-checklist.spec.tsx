import { fireEvent, render, screen } from '@testing-library/react';
import { DepartamentosChecklist } from './departamentos-checklist';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/hooks/use-departments', () => ({
  useDepartments: () => ({
    data: [
      { id: 'dep-rh', nome: 'RH', isActive: true },
      { id: 'dep-fin', nome: 'Financeiro', isActive: true },
      { id: 'dep-old', nome: 'Extinto', isActive: false },
    ],
  }),
}));

const onChange = jest.fn();

it('should offer the active departamentos to a common user', () => {
  render(<DepartamentosChecklist role="VIEWER" value={['dep-rh']} onChange={onChange} />);

  expect(screen.getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(['Financeiro', 'RH']);
  expect(screen.getByRole('checkbox', { name: 'RH' })).toBeChecked();

  fireEvent.click(screen.getByRole('checkbox', { name: 'Financeiro' }));
  expect(onChange).toHaveBeenCalledWith(['dep-rh', 'dep-fin']);
});

it.each(['ADMIN', 'SUPER_ADMIN'] as const)('should offer none to %s, who works in all of them', (role) => {
  render(<DepartamentosChecklist role={role} value={['dep-rh']} onChange={onChange} />);

  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByText('Administradores acessam todos os departamentos.')).toBeInTheDocument();
});
