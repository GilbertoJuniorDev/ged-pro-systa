import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Classe } from './classe.entity';
import { Department } from './department.entity';

@Entity('classe_departments')
@Unique(['classeId', 'departamentoId'])
export class ClasseDepartment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'classe_id', type: 'uuid' })
  classeId!: string;

  @ManyToOne(() => Classe, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'classe_id' })
  classe!: Classe;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  @ManyToOne(() => Department, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departamento_id' })
  departamento!: Department;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
