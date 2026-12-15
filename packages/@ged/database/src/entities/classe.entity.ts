import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import type { ClasseDepartment } from './classe-department.entity';

// Nó do Plano de Classificação (único da instância). Substitui DocumentSeries (ADR 0003);
// durante o expand as duas convivem.
@Entity('classes')
export class Classe {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Código hierárquico, único no plano (ex.: "010.1").
  @Column({ name: 'codigo', unique: true })
  codigo!: string;

  @Column({ name: 'nome' })
  nome!: string;

  @Column({ name: 'descricao', type: 'varchar', nullable: true })
  descricao!: string | null;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ name: 'classe_mae_id', type: 'uuid', nullable: true })
  classeMaeId!: string | null;

  @ManyToOne(() => Classe, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'classe_mae_id' })
  classeMae!: Classe | null;

  // Restrição opcional a departamentos; vazio = vale para todos.
  @OneToMany('ClasseDepartment', 'classe')
  departamentos!: ClasseDepartment[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
