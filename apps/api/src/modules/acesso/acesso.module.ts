import { Module } from '@nestjs/common';
import { USER_PERMISSIONS_SERVICE } from '../../common/guards/permissions.guard';
import { ContaAtualService } from './conta-atual.service';
import { PonteModeloAntigo } from './ponte-modelo-antigo';

@Module({
  providers: [
    ContaAtualService,
    PonteModeloAntigo,
    // As checagens antigas pedem este token e recebem a ponte.
    { provide: USER_PERMISSIONS_SERVICE, useExisting: PonteModeloAntigo },
  ],
  exports: [ContaAtualService, PonteModeloAntigo, USER_PERMISSIONS_SERVICE],
})
export class AcessoModule {}
