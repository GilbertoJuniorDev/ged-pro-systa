import { Module } from '@nestjs/common';
import { ContaAtualService } from './conta-atual.service';

@Module({
  providers: [ContaAtualService],
  exports: [ContaAtualService],
})
export class AcessoModule {}
