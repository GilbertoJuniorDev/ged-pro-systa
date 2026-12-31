import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
} from 'typeorm';
import { Perfil } from './perfil.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'name' })
  name!: string;

  @Column({ name: 'email', unique: true })
  email!: string;

  // Nulo só enquanto o Convite está pendente: o banco garante que um acompanha o outro.
  @Column({ name: 'password_hash', type: 'varchar', nullable: true, select: false })
  passwordHash!: string | null;

  // Quem foi convidado e ainda não criou a senha. Não entra no sistema.
  @Column({ name: 'convite_pendente', default: false })
  convitePendente!: boolean;

  // SHA-256 do código do link. Fica depois do uso, para reconhecer um link já usado.
  @Column({ name: 'convite_codigo_hash', type: 'varchar', length: 64, nullable: true, unique: true, select: false })
  conviteCodigoHash!: string | null;

  @Column({ name: 'convite_expira_em', type: 'timestamptz', nullable: true })
  conviteExpiraEm!: Date | null;

  // Quando o servidor de e-mail aceitou o link atual. Nulo: não foi enviado.
  @Column({ name: 'convite_enviado_em', type: 'timestamptz', nullable: true })
  conviteEnviadoEm!: Date | null;

  @Column({ name: 'ultimo_acesso_em', type: 'timestamptz', nullable: true })
  ultimoAcessoEm!: Date | null;

  // A conta da Systa. Gravar um usuário não mexe nesta coluna, nem na criação nem na alteração: só a carga
  // inicial a liga, por SQL, para nenhuma tela ou importação fazer um Super Admin por engano.
  @Column({ name: 'super_admin', type: 'boolean', default: false, insert: false, update: false })
  superAdmin!: boolean;

  // Perfil da empresa: no máximo um. Super Admin (Systa) não tem perfil.
  @Column({ name: 'perfil_empresa_id', type: 'uuid', nullable: true })
  perfilEmpresaId!: string | null;

  @ManyToOne(() => Perfil, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'perfil_empresa_id' })
  perfilEmpresa!: Perfil | null;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany('RefreshToken', 'user')
  refreshTokens!: unknown[];

  @OneToOne('PhysicalPerson', 'usuario')
  pessoaFisica!: unknown;

  @OneToMany('UserDepartment', 'usuario')
  usuarioDepartamentos!: unknown[];

  @OneToMany('AuditLog', 'usuario')
  auditLogs!: unknown[];
}
