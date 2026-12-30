import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { NivelAcesso } from './nivel-acesso';
import { User } from './user.entity';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'usuario_id', type: 'varchar', nullable: true })
  usuarioId!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'usuario_id' })
  usuario!: User | null;

  @Column({ name: 'acao' })
  acao!: string;

  @Column({ name: 'entidade', type: 'varchar', nullable: true })
  entidade!: string | null;

  @Column({ name: 'entidade_id', type: 'varchar', nullable: true })
  entidadeId!: string | null;

  @Column({ name: 'ip_cliente', type: 'varchar', nullable: true })
  ipCliente!: string | null;

  @Column({ name: 'user_agent', type: 'varchar', nullable: true })
  userAgent!: string | null;

  @Column({ name: 'dados_anteriores', type: 'jsonb', nullable: true })
  dadosAnteriores!: Record<string, unknown> | null;

  @Column({ name: 'dados_novos', type: 'jsonb', nullable: true })
  dadosNovos!: Record<string, unknown> | null;

  // Só em registro de Documento: o Nível de acesso que ele tinha depois do ato. Decide se os dados
  // aparecem quando o Documento não existe mais. Nulo nos registros anteriores à coluna.
  @Column({ name: 'nivel_acesso', type: 'varchar', length: 20, nullable: true })
  nivelAcesso!: NivelAcesso | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
