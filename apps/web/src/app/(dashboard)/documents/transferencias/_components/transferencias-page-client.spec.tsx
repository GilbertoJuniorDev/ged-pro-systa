import { render, screen } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import type { PermissaoDoDepartamento } from '@ged/types';
import { comPerfil, perfilCom } from '../../../../../../test/perfil';
import { TransferenciasPageClient } from './transferencias-page-client';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/components/documents/transferencia-list', () => ({ TransferenciaList: () => <p>Fila</p> }));

const FIN = { id: 'dept-fin', nome: 'Financeiro' };
const AVISO = 'Você não tem permissão para transferir documentos.';

it.each<[PermissaoDoDepartamento, string, string]>([
  ['TRANSFERIR_RECOLHER', 'Fila', AVISO],
  ['EDITAR_DOCUMENTOS', AVISO, 'Fila'],
])('with %s in the active departamento, should show "%s"', (permissao, aparece, ausente) => {
  jest.mocked(useSession as jest.Mock).mockReturnValue({
    data: { user: { role: 'VIEWER', modoUso: 'GED', departamentoAtivo: FIN } },
  });
  render(<TransferenciasPageClient />, comPerfil(perfilCom([{ ...FIN, permissoes: [permissao] }])));

  expect(screen.getByText(aparece)).toBeInTheDocument();
  expect(screen.queryByText(ausente)).not.toBeInTheDocument();
});
