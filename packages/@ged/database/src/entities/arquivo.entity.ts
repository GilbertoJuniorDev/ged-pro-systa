import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Department } from './department.entity';
import { Enderecamento } from './enderecamento.entity';
import { User } from './user.entity';
import { NIVEL_ACESSO, type NivelAcesso } from './nivel-acesso';

// "Arquivo" aqui é a unidade de guarda física (dossiê/pasta no nível mais externo
// da hierarquia arquivística), diferente dos campos `arquivo_*` de `Document`
// (que descrevem o binário anexado ao documento).
export const ARQUIVO_STATUS = {
  ABERTO: 'ABERTO',
  ENCERRADO: 'ENCERRADO',
} as const;

export type ArquivoStatus = (typeof ARQUIVO_STATUS)[keyof typeof ARQUIVO_STATUS];

export const SUPORTE_ARQUIVO = {
  FISICO: 'FISICO',
  DIGITAL: 'DIGITAL',
  HIBRIDO: 'HIBRIDO',
} as const;

export type SuporteArquivo = (typeof SUPORTE_ARQUIVO)[keyof typeof SUPORTE_ARQUIVO];

@Entity('arquivos')
@Unique(['departamentoId', 'ano', 'sequencia'])
export class Arquivo {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'codigo' })
  codigo!: string;

  @Column({ name: 'ano', type: 'int' })
  ano!: number;

  @Column({ name: 'sequencia', type: 'int' })
  sequencia!: number;

  @Column({ name: 'nome' })
  nome!: string;

  @Column({ name: 'descricao', type: 'varchar', nullable: true })
  descricao!: string | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ['ABERTO', 'ENCERRADO'],
    default: ARQUIVO_STATUS.ABERTO,
  })
  status!: ArquivoStatus;

  @Column({ name: 'data_encerramento', type: 'timestamp', nullable: true })
  dataEncerramento!: Date | null;

  @Column({ name: 'encerrado_por_id', type: 'uuid', nullable: true })
  encerradoPorId!: string | null;

  // Local físico de guarda (nó do Endereçamento); substitui os antigos campos de texto livre.
  @Column({ name: 'enderecamento_id', type: 'uuid', nullable: true })
  enderecamentoId!: string | null;

  @ManyToOne(() => Enderecamento, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'enderecamento_id' })
  enderecamento!: Enderecamento | null;

  @Column({
    name: 'suporte',
    type: 'enum',
    enum: ['FISICO', 'DIGITAL', 'HIBRIDO'],
    default: SUPORTE_ARQUIVO.FISICO,
  })
  suporte!: SuporteArquivo;

  @Column({ name: 'responsavel_id', type: 'uuid', nullable: true })
  responsavelId!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'responsavel_id' })
  responsavel!: User | null;

  // Data de abertura (date: o Postgres devolve 'YYYY-MM-DD').
  @Column({ name: 'data_abertura', type: 'date' })
  dataAbertura!: string;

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

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
