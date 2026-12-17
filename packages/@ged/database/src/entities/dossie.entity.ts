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
import { Classe } from './classe.entity';
import { Temporalidade } from './temporalidade.entity';

export const DOSSIE_STATUS = {
  ABERTO: 'ABERTO',
  ENCERRADO: 'ENCERRADO',
} as const;

export type DossieStatus = (typeof DOSSIE_STATUS)[keyof typeof DOSSIE_STATUS];

@Entity('dossies')
export class Dossie {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'nome' })
  nome!: string;

  @Column({ name: 'descricao', type: 'varchar', nullable: true })
  descricao!: string | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ['ABERTO', 'ENCERRADO'],
    default: DOSSIE_STATUS.ABERTO,
  })
  status!: DossieStatus;

  @Column({ name: 'data_abertura', type: 'date', default: () => 'CURRENT_DATE' })
  dataAbertura!: Date;

  // Encerramento: inicia a contagem dos prazos por ENCERRAMENTO_DOSSIE. Nula enquanto aberto
  // (e depois de reaberto).
  @Column({ name: 'data_encerramento', type: 'date', nullable: true })
  dataEncerramento!: Date | null;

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

  @Column({ name: 'classe_id', type: 'uuid', nullable: true })
  classeId!: string | null;

  @ManyToOne(() => Classe, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'classe_id' })
  classe!: Classe | null;

  // Versão da Temporalidade aplicada (fixada no encerramento do Dossiê).
  @Column({ name: 'temporalidade_id', type: 'uuid', nullable: true })
  temporalidadeId!: string | null;

  @ManyToOne(() => Temporalidade, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'temporalidade_id' })
  temporalidade!: Temporalidade | null;

  @Column({ name: 'interessado_nome', type: 'varchar', length: 200, nullable: true })
  interessadoNome!: string | null;

  // CPF (11) ou CNPJ (14), só dígitos.
  @Column({ name: 'interessado_documento', type: 'varchar', length: 14, nullable: true })
  interessadoDocumento!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
