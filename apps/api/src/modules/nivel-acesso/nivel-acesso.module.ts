import { Module } from '@nestjs/common';
import { AcessoModule } from '../acesso/acesso.module';
import { NivelAcessoCascataService } from './nivel-acesso-cascata.service';

@Module({
  imports: [AcessoModule],
  providers: [NivelAcessoCascataService],
  exports: [NivelAcessoCascataService],
})
export class NivelAcessoModule {}
