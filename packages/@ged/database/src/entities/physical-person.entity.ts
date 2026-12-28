import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';

@Entity('physical_persons')
export class PhysicalPerson {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', unique: true })
  userId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  usuario!: User;

  @Column({ name: 'nome' })
  nome!: string;

  @Column({ name: 'sobrenome' })
  sobrenome!: string;

  /** Só dígitos; nulo quando não informado. */
  @Column({ name: 'cpf', type: 'varchar', unique: true, length: 11, nullable: true })
  cpf!: string | null;

  @OneToMany('Address', 'physicalPerson')
  addresses!: unknown[];

  @OneToMany('Phone', 'physicalPerson')
  phones!: unknown[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
