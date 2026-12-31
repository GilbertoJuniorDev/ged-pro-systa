import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { TIPO_DE_ACESSO, type TipoDeAcesso } from '@ged/types';
import { Document } from './document.entity';
import { Department } from './department.entity';

@Entity('document_access_departments')
@Unique(['documentId', 'departamentoId'])
export class DocumentAccessDepartment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'document_id', type: 'uuid' })
  documentId!: string;

  @ManyToOne(() => Document, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'document_id' })
  document!: Document;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  @ManyToOne(() => Department, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departamento_id' })
  departamento!: Department;

  @Column({ type: 'enum', enum: Object.values(TIPO_DE_ACESSO), default: TIPO_DE_ACESSO.LEITURA })
  tipo!: TipoDeAcesso;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
