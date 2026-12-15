import { Module } from '@nestjs/common';
import { UserPermissionsModule } from '../user-permissions/user-permissions.module';
import { NivelAcessoCascataService } from './nivel-acesso-cascata.service';

@Module({
  imports: [UserPermissionsModule],
  providers: [NivelAcessoCascataService],
  exports: [NivelAcessoCascataService],
})
export class NivelAcessoModule {}
