import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Perfil } from '@ged/database';
import type { IPerfilRepository } from './interfaces/perfil-repository.interface';

@Injectable()
export class PerfisRepository implements IPerfilRepository {
  constructor(
    @InjectRepository(Perfil)
    private readonly repo: Repository<Perfil>,
  ) {}

  findAll(): Promise<Perfil[]> {
    return this.repo.find({ order: { nome: 'ASC' } });
  }
}
