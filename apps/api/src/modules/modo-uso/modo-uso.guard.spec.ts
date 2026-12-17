import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MODO_USO } from '@ged/database';
import type { ModoUso } from '@ged/database';
import type { ModoUsoService } from './modo-uso.service';
import { ModoUsoGuard } from './modo-uso.guard';
import { ExigeModoUso, SomenteGed } from './exige-modo-uso.decorator';

class Rotas {
  @SomenteGed()
  soGed(): void {}

  @ExigeModoUso(MODO_USO.RED)
  soRed(): void {}

  livre(): void {}
}

function contextoDe(handler: () => void): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Rotas,
  } as unknown as ExecutionContext;
}

describe('ModoUsoGuard', () => {
  let modoAtual: ModoUso;
  let permite: jest.Mock;
  let guard: ModoUsoGuard;

  beforeEach(() => {
    modoAtual = MODO_USO.GED;
    permite = jest.fn(async (modos: readonly ModoUso[]) => modos.includes(modoAtual));
    guard = new ModoUsoGuard(new Reflector(), { permite } as unknown as ModoUsoService);
  });

  it('should let an unmarked route through without reading the modo', async () => {
    await expect(guard.canActivate(contextoDe(Rotas.prototype.livre))).resolves.toBe(true);
    expect(permite).not.toHaveBeenCalled();
  });

  it('should let a GED-only route through in modo GED', async () => {
    await expect(guard.canActivate(contextoDe(Rotas.prototype.soGed))).resolves.toBe(true);
  });

  it('should refuse a GED-only route in modo RED with 403', async () => {
    modoAtual = MODO_USO.RED;
    await expect(guard.canActivate(contextoDe(Rotas.prototype.soGed))).rejects.toThrow(
      new ForbiddenException('Operação disponível apenas no modo GED'),
    );
  });

  it('should refuse a RED-only route in modo GED', async () => {
    await expect(guard.canActivate(contextoDe(Rotas.prototype.soRed))).rejects.toThrow(
      new ForbiddenException('Operação disponível apenas no modo RED'),
    );
  });
});
