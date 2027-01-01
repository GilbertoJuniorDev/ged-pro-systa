import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { DecisaoAvaliacao, TipoItem } from '@ged/types';

// A decisão sobre um Dossiê ou Documento avulso que cumpriu os prazos. O item não tem chave estrangeira:
// o histórico fica depois que a Eliminação o apaga. O banco só aceita uma decisão em vigor por item.
@Entity('avaliacoes')
export class Avaliacao {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'item_tipo', type: 'varchar', length: 10 })
  itemTipo!: TipoItem;

  @Column({ name: 'item_id', type: 'uuid' })
  itemId!: string;

  @Column({ name: 'decisao', type: 'varchar', length: 12 })
  decisao!: DecisaoAvaliacao;

  @Column({ name: 'justificativa', type: 'varchar', length: 1000, nullable: true })
  justificativa!: string | null;

  // Coluna `date`: 'YYYY-MM-DD'. Só em PRORROGAR.
  @Column({ name: 'prorrogado_ate', type: 'date', nullable: true })
  prorrogadoAte!: string | null;

  // Os Documentos do item quando se decidiu. Se outro entra no Dossiê, a decisão não vale para ele, e o Dossiê
  // precisa ser avaliado de novo.
  @Column({ name: 'documentos', type: 'uuid', array: true })
  documentos!: string[];

  @Column({ name: 'decidido_por', type: 'uuid', nullable: true })
  decididoPor!: string | null;

  // Como a pessoa se chamava: continua se a conta for excluída.
  @Column({ name: 'decidido_por_nome', type: 'varchar' })
  decididoPorNome!: string;

  @Column({ name: 'decidido_em', type: 'timestamptz' })
  decididoEm!: Date;

  // Nula: é a decisão em vigor. As demais são o histórico.
  @Column({ name: 'substituida_em', type: 'timestamptz', nullable: true })
  substituidaEm!: Date | null;
}
