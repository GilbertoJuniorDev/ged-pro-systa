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
import { User } from './user.entity';

export const DESTINACAO_FINAL = {
  GUARDA_PERMANENTE: 'GUARDA_PERMANENTE',
  ELIMINACAO: 'ELIMINACAO',
} as const;

export type DestinacaoFinal = (typeof DESTINACAO_FINAL)[keyof typeof DESTINACAO_FINAL];

export const UNIDADE_PRAZO = {
  MESES: 'MESES',
  ANOS: 'ANOS',
} as const;

export type UnidadePrazo = (typeof UNIDADE_PRAZO)[keyof typeof UNIDADE_PRAZO];

export const EVENTO_INICIO = {
  ENCERRAMENTO_DOSSIE: 'ENCERRAMENTO_DOSSIE',
  DATA_DOCUMENTO: 'DATA_DOCUMENTO',
} as const;

export type EventoInicio = (typeof EVENTO_INICIO)[keyof typeof EVENTO_INICIO];

// Versão da Temporalidade de uma Classe folha. Imutável: publicar uma regra nova cria
// outra linha com `versao` + 1, para que cada Documento seja rastreável à regra aplicada.
@Entity('temporalidades')
@Unique(['classeId', 'versao'])
export class Temporalidade {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'classe_id', type: 'uuid' })
  classeId!: string;

  @ManyToOne(() => Classe, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'classe_id' })
  classe!: Classe;

  @Column({ name: 'versao', type: 'int' })
  versao!: number;

  @Column({ name: 'prazo_corrente', type: 'int' })
  prazoCorrente!: number;

  @Column({ name: 'prazo_intermediario', type: 'int' })
  prazoIntermediario!: number;

  @Column({ name: 'unidade', type: 'enum', enum: ['MESES', 'ANOS'] })
  unidade!: UnidadePrazo;

  @Column({
    name: 'evento_inicio',
    type: 'enum',
    enum: ['ENCERRAMENTO_DOSSIE', 'DATA_DOCUMENTO'],
  })
  eventoInicio!: EventoInicio;

  @Column({
    name: 'destinacao',
    type: 'enum',
    enum: ['GUARDA_PERMANENTE', 'ELIMINACAO'],
  })
  destinacao!: DestinacaoFinal;

  @Column({ name: 'base_legal', type: 'text', nullable: true })
  baseLegal!: string | null;

  @Column({ name: 'observacao', type: 'text', nullable: true })
  observacao!: string | null;

  // Coluna `date`: chega do banco como 'YYYY-MM-DD'.
  @Column({ name: 'vigente_desde', type: 'date' })
  vigenteDesde!: string;

  @Column({ name: 'criado_por', type: 'uuid', nullable: true })
  criadoPor!: string | null;

  // Carregado só pelo histórico, com id e nome. Nulo quando o usuário foi removido (a FK zera
  // `criado_por`).
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'criado_por' })
  autor?: User | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
