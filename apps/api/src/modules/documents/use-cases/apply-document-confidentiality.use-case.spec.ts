import { BadRequestException } from '@nestjs/common';
import { NIVEL_ACESSO, ROLE } from '@ged/database';
import type { JwtPayload } from '@ged/types';
import { ApplyDocumentConfidentialityUseCase } from './apply-document-confidentiality.use-case';

const makeUser = (overrides: Partial<JwtPayload> = {}): JwtPayload => ({
  sub: 'user-1',
  email: 'user@ged.local',
  role: ROLE.VIEWER,
  ...overrides,
});

describe('ApplyDocumentConfidentialityUseCase', () => {
  let useCase: ApplyDocumentConfidentialityUseCase;
  let manager: {
    find: jest.Mock;
    delete: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };

  beforeEach(() => {
    useCase = new ApplyDocumentConfidentialityUseCase();
    manager = {
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn(),
      create: jest.fn((_entity, data) => data),
      save: jest.fn(),
    };
  });

  it('keeps the default RESTRITO when neither a level nor grants are requested', async () => {
    const result = await useCase.execute(
      {
        documentId: 'doc-1',
        requestedNivelAcesso: undefined,
        requestedAccessDepartamentoIds: undefined,
        requestedAccessUserIds: undefined,
        actingUser: makeUser({ role: ROLE.VIEWER }),
      },
      manager as never,
    );

    expect(result.nivelAcesso).toBe(NIVEL_ACESSO.RESTRITO);
  });

  it('an ADMIN can set PUBLICO with no grants required', async () => {
    const result = await useCase.execute(
      {
        documentId: 'doc-1',
        requestedNivelAcesso: NIVEL_ACESSO.PUBLICO,
        requestedAccessDepartamentoIds: undefined,
        requestedAccessUserIds: undefined,
        actingUser: makeUser({ role: ROLE.ADMIN }),
      },
      manager as never,
    );

    expect(result.nivelAcesso).toBe(NIVEL_ACESSO.PUBLICO);
  });

  it('an ADMIN setting SIGILOSO with no accessUserIds throws BadRequestException', async () => {
    await expect(
      useCase.execute(
        {
          documentId: 'doc-1',
          requestedNivelAcesso: NIVEL_ACESSO.SIGILOSO,
          requestedAccessDepartamentoIds: undefined,
          requestedAccessUserIds: [],
          actingUser: makeUser({ role: ROLE.ADMIN }),
        },
        manager as never,
      ),
    ).rejects.toThrow(
      new BadRequestException('Documentos sigilosos exigem ao menos um usuário com acesso'),
    );
  });

  it('SIGILOSO auto-includes the acting user in accessUserIds', async () => {
    await useCase.execute(
      {
        documentId: 'doc-1',
        requestedNivelAcesso: NIVEL_ACESSO.SIGILOSO,
        requestedAccessDepartamentoIds: undefined,
        requestedAccessUserIds: ['other-user'],
        actingUser: makeUser({ sub: 'acting-user', role: ROLE.ADMIN }),
      },
      manager as never,
    );

    const savedRows = manager.save.mock.calls[0][1] as Array<{ usuarioId: string }>;
    expect(savedRows.map((r) => r.usuarioId).sort()).toEqual(['acting-user', 'other-user']);
  });

  it('switching to PUBLICO clears any existing department/user grants', async () => {
    manager.find.mockImplementation((entity: { name: string }) => {
      if (entity.name === 'DocumentAccessDepartment') {
        return Promise.resolve([{ departamentoId: 'dept-1' }]);
      }
      return Promise.resolve([]);
    });

    await useCase.execute(
      {
        documentId: 'doc-1',
        requestedNivelAcesso: NIVEL_ACESSO.PUBLICO,
        requestedAccessDepartamentoIds: undefined,
        requestedAccessUserIds: undefined,
        actingUser: makeUser({ role: ROLE.ADMIN }),
      },
      manager as never,
    );

    expect(manager.delete).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'DocumentAccessDepartment' }),
      { documentId: 'doc-1' },
    );
  });

  it('requestedNivelAcesso undefined on update leaves the level unchanged (returns RESTRITO default only as the no-op signal for the caller to skip)', async () => {
    // When nothing is requested (update without touching confidentiality), the use-case
    // still needs a level to return the grant-sync no-op cleanly — the caller (documents.service.ts)
    // only invokes this use-case at all when at least one of nivelAcesso/accessUserIds/
    // accessDepartamentoIds is present in the update payload (see Task 6).
    const result = await useCase.execute(
      {
        documentId: 'doc-1',
        requestedNivelAcesso: undefined,
        requestedAccessDepartamentoIds: ['dept-1'],
        requestedAccessUserIds: undefined,
        actingUser: makeUser({ role: ROLE.ADMIN }),
      },
      manager as never,
    );

    expect(result.nivelAcesso).toBe(NIVEL_ACESSO.RESTRITO);
  });
});
