import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Perfil } from '@ged/database';
import { RolesGuard } from '../../common/guards/roles.guard';
import { DarPerfisService } from './concessao/dar-perfis.service';
import { MudancaDeContasService } from './concessao/mudanca-de-contas.service';
import { PerfisController } from './perfis.controller';
import { PerfisRepository } from './perfis.repository';
import { PerfisService, PERFIL_REPOSITORY } from './perfis.service';

@Module({
  imports: [TypeOrmModule.forFeature([Perfil])],
  controllers: [PerfisController],
  providers: [
    { provide: PERFIL_REPOSITORY, useClass: PerfisRepository },
    PerfisService,
    DarPerfisService,
    MudancaDeContasService,
    RolesGuard,
  ],
  exports: [DarPerfisService, MudancaDeContasService],
})
export class PerfisModule {}
