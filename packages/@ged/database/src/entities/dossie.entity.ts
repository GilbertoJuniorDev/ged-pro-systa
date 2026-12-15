import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Department } from './department.entity';
import { Arquivo } from './arquivo.entity';
import { NIVEL_ACESSO, type NivelAcesso } from './nivel-acesso';

@Entity('dossies')
export class Dossie {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'nome' })
  nome!: string;

  @Column({ name: 'descricao', type: 'varchar', nullable: true })
  descricao!: string | null;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @Column({
    name: 'nivel_acesso',
    type: 'enum',
    enum: ['PUBLICO', 'RESTRITO', 'SIGILOSO'],
    default: NIVEL_ACESSO.RESTRITO,
  })
  nivelAcesso!: NivelAcesso;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  @ManyToOne(() => Department, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departamento_id' })
  departamento!: Department;

  @Column({ name: 'arquivo_id', type: 'uuid', nullable: true })
  arquivoId!: string | null;

  @ManyToOne(() => Arquivo, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'arquivo_id' })
  arquivo!: Arquivo | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
