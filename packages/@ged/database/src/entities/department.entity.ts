import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import type { DepartmentColor, DepartmentIcon } from '@ged/types';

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

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany('UserDepartment', 'departamento')
  usuarioDepartamentos!: unknown[];
}
