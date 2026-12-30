import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ROLE, User } from '@ged/database';

/** O Responsável é uma pessoa ativa. A conta da Systa não aparece para a empresa. */
const podeSer = ({ isActive, role }: User): boolean => isActive && role !== ROLE.SUPER_ADMIN;

export async function assertResponsavel(manager: EntityManager, usuarioId: string): Promise<void> {
  const usuario = await manager.findOneBy(User, { id: usuarioId });
  if (!usuario || !podeSer(usuario)) {
    throw new BadRequestException('Responsável não encontrado ou inativo');
  }
}

export async function listarResponsaveis(manager: EntityManager): Promise<{ id: string; nome: string }[]> {
  const usuarios = await manager.find(User, { where: { isActive: true }, order: { name: 'ASC' } });
  return usuarios.filter(podeSer).map(({ id, name }) => ({ id, nome: name }));
}
