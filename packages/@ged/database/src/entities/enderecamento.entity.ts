import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

// Níveis do Endereçamento, do mais externo para o mais interno. A ordem importa: um nó só
// pode ficar sob um nó de nível mais externo (pode pular níveis: caixa direto na sala).
export const NIVEL_ENDERECAMENTO = {
  PREDIO: 'PREDIO',
  SALA: 'SALA',
  ESTANTE: 'ESTANTE',
  PRATELEIRA: 'PRATELEIRA',
  CAIXA: 'CAIXA',
} as const;

export type NivelEnderecamento = (typeof NIVEL_ENDERECAMENTO)[keyof typeof NIVEL_ENDERECAMENTO];

// Nó do cadastro de locais físicos (prédio > sala > estante > prateleira > caixa) onde os
// Arquivos ficam guardados. Irmãos do mesmo nível não repetem nome (comparado pelo nome normalizado).
@Entity('enderecamentos')
export class Enderecamento {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    name: 'nivel',
    type: 'enum',
    enum: ['PREDIO', 'SALA', 'ESTANTE', 'PRATELEIRA', 'CAIXA'],
  })
  nivel!: NivelEnderecamento;

  @Column({ name: 'nome' })
  nome!: string;

  // Nome sem espaços extras e em minúsculas: chave de unicidade entre irmãos.
  @Column({ name: 'nome_normalizado' })
  nomeNormalizado!: string;

  @Column({ name: 'pai_id', type: 'uuid', nullable: true })
  paiId!: string | null;

  @ManyToOne(() => Enderecamento, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'pai_id' })
  pai!: Enderecamento | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
