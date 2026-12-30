import { BadRequestException } from '@nestjs/common';
import { Department, DocumentAccessDepartment, DocumentAccessUser, NIVEL_ACESSO, ROLE, type NivelAcesso } from '@ged/database';
import type { TipoDeAcesso } from '@ged/types';
import { BancoFalso } from '../../../../test/fakes/banco.fakes';
import {
  ApplyDocumentConfidentialityUseCase,
  type ApplyConfidentialityInput,
} from './apply-document-confidentiality.use-case';

const documentId = 'doc-1';
const actingUser = { sub: 'quem-altera', email: 'user@ged.local', role: ROLE.VIEWER };

describe('ApplyDocumentConfidentialityUseCase', () => {
  let banco: BancoFalso;

  beforeEach(() => {
    banco = new BancoFalso();
    for (const id of ['dono', 'rh', 'compras']) banco.inserir(Department, { id, nome: id, isActive: true });
  });

  const aplicar = (
    nivelAtual: NivelAcesso | null,
    pedido: Partial<ApplyConfidentialityInput>,
  ): Promise<{ nivelAcesso: NivelAcesso }> =>
    new ApplyDocumentConfidentialityUseCase().execute(
      {
        documentId,
        departamentoId: 'dono',
        nivelAtual,
        requestedNivelAcesso: undefined,
        requestedAdicionais: undefined,
        requestedAccessUserIds: undefined,
        actingUser,
        ...pedido,
      },
      banco.manager,
    );
  const compartilhado = (tipos: Record<string, TipoDeAcesso>): void => {
    for (const [departamentoId, tipo] of Object.entries(tipos)) {
      banco.inserir(DocumentAccessDepartment, { documentId, departamentoId, tipo });
    }
  };
  const adicionais = (): Record<string, TipoDeAcesso> =>
    Object.fromEntries(banco.linhas(DocumentAccessDepartment).map(({ departamentoId, tipo }) => [departamentoId, tipo]));
  const pessoas = (): string[] => banco.linhas(DocumentAccessUser).map(({ usuarioId }) => usuarioId).sort();

  it('should be Restrito, shared with nobody, when a new Documento says nothing', async () => {
    expect(await aplicar(null, {})).toEqual({ nivelAcesso: NIVEL_ACESSO.RESTRITO });
    expect(adicionais()).toEqual({});
  });

  it('should share in Leitura when the type is not informed, and never with the owner', async () => {
    await aplicar(null, {
      requestedAdicionais: [
        { departamentoId: 'RH' }, { departamentoId: 'compras', tipo: 'EDICAO' }, { departamentoId: 'dono', tipo: 'EDICAO' },
      ],
    });

    expect(adicionais()).toEqual({ rh: 'LEITURA', compras: 'EDICAO' });
  });

  it('should leave as it is what the pedido does not say, at the same level', async () => {
    compartilhado({ rh: 'EDICAO' });

    await aplicar(NIVEL_ACESSO.RESTRITO, { requestedAccessUserIds: ['alguem'] });
    await aplicar(NIVEL_ACESSO.RESTRITO, { requestedNivelAcesso: NIVEL_ACESSO.RESTRITO });
    expect(adicionais()).toEqual({ rh: 'EDICAO' });

    await aplicar(NIVEL_ACESSO.RESTRITO, { requestedAdicionais: [{ departamentoId: 'rh' }, { departamentoId: 'compras' }] });
    expect(adicionais()).toEqual({ rh: 'EDICAO', compras: 'LEITURA' });
  });

  it('should change the type of one, and take out the ones not sent', async () => {
    compartilhado({ rh: 'EDICAO', compras: 'LEITURA' });

    await aplicar(NIVEL_ACESSO.RESTRITO, { requestedAdicionais: [{ departamentoId: 'rh', tipo: 'LEITURA' }] });

    expect(adicionais()).toEqual({ rh: 'LEITURA' });
  });

  it('should start the releases over when the level changes', async () => {
    compartilhado({ rh: 'LEITURA' });

    await aplicar(NIVEL_ACESSO.RESTRITO, { requestedNivelAcesso: NIVEL_ACESSO.PUBLICO });

    expect(adicionais()).toEqual({});
  });

  it('should ask for someone to open a Sigiloso, and include who raised it', async () => {
    const sigiloso = { requestedNivelAcesso: NIVEL_ACESSO.SIGILOSO };
    const recusa = new BadRequestException('Documentos sigilosos exigem ao menos um usuário com acesso');

    await expect(aplicar(NIVEL_ACESSO.RESTRITO, sigiloso)).rejects.toThrow(recusa);
    await aplicar(NIVEL_ACESSO.RESTRITO, { ...sigiloso, requestedAccessUserIds: ['outra'] });
    expect(pessoas()).toEqual(['outra', 'quem-altera']);

    await aplicar(NIVEL_ACESSO.SIGILOSO, sigiloso);
    expect(pessoas()).toEqual(['outra', 'quem-altera']);
    await expect(aplicar(NIVEL_ACESSO.SIGILOSO, { requestedAccessUserIds: [] })).rejects.toThrow(recusa);
  });
});
