import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import type { CodigoPermissao, Escopo } from '@ged/types';

// Conjunto nomeado de permissões, da empresa ou do departamento (ADR 0006).
@Entity('perfis')
export class Perfil {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Único no escopo, sem diferenciar maiúsculas.
  @Column({ name: 'nome', type: 'varchar', length: 100 })
  nome!: string;

  @Column({ name: 'escopo', type: 'varchar', length: 20 })
  escopo!: Escopo;

  @Column({ name: 'descricao', type: 'varchar', length: 255, nullable: true })
  descricao!: string | null;

  // Códigos de `PERMISSOES` (@ged/types), do mesmo escopo do perfil.
  @Column({ name: 'permissoes', type: 'text', array: true, default: [] })
  permissoes!: CodigoPermissao[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
