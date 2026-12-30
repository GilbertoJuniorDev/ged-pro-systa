import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { DepartmentColor, DepartmentIcon } from '@ged/types';
import { User } from './user.entity';

@Entity('departments')
export class Department {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'nome', unique: true })
  nome!: string;

  // Sigla única do departamento, usada no código dos Arquivos novos ("FIN-2026-001").
  @Column({ name: 'sigla', type: 'varchar', length: 10, unique: true })
  sigla!: string;

  @Column({ name: 'descricao', type: 'varchar', nullable: true })
  descricao!: string | null;

  // Listas fechadas de @ged/types, validadas pela API; nulo = ícone ou cor neutros.
  @Column({ name: 'icone', type: 'varchar', length: 30, nullable: true })
  icone!: DepartmentIcon | null;

  @Column({ name: 'cor', type: 'varchar', length: 20, nullable: true })
  cor!: DepartmentColor | null;

  // A quem recorrer. Não dá permissão nenhuma.
  @Column({ name: 'responsavel_id', type: 'uuid', nullable: true })
  responsavelId!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'responsavel_id' })
  responsavel?: User | null;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany('UserDepartment', 'departamento')
  usuarioDepartamentos!: unknown[];
}
