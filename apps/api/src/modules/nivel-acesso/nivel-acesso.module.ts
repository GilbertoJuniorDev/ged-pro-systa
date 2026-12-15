import { Module } from '@nestjs/common';
import { NivelAcessoCascataService } from './nivel-acesso-cascata.service';

@Module({
  providers: [NivelAcessoCascataService],
  exports: [NivelAcessoCascataService],
})
export class NivelAcessoModule {}
