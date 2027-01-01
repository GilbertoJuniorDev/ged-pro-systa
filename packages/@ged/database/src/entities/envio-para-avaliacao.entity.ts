import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

// Documento com a Validade vencida que alguém enviou do Acervo para a Avaliação. No máximo um aberto por
// Documento, e sai junto com ele.
@Entity('envios_para_avaliacao')
export class EnvioParaAvaliacao {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'document_id', type: 'uuid' })
  documentId!: string;

  @Column({ name: 'motivo', type: 'varchar', length: 500 })
  motivo!: string;

  @Column({ name: 'enviado_por', type: 'uuid', nullable: true })
  enviadoPor!: string | null;

  @Column({ name: 'enviado_por_nome', type: 'varchar' })
  enviadoPorNome!: string;

  @Column({ name: 'enviado_em', type: 'timestamptz' })
  enviadoEm!: Date;

  // Mantido como está, ou decidido na Avaliação.
  @Column({ name: 'resolvido_em', type: 'timestamptz', nullable: true })
  resolvidoEm!: Date | null;

  @Column({ name: 'resolvido_por', type: 'uuid', nullable: true })
  resolvidoPor!: string | null;
}
