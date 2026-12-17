import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

// Tipo documental: lista controlada mantida pelo administrador (Ofício, Contrato, Ata...).
// Escolhido ao Protocolar, evita grafias divergentes do mesmo tipo. Nome único sem
// distinção de maiúsculas (índice em LOWER(nome) na migration).
@Entity('tipos_documentais')
export class TipoDocumental {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'nome', type: 'varchar', length: 100 })
  nome!: string;

  @Column({ name: 'descricao', type: 'varchar', length: 255, nullable: true })
  descricao!: string | null;

  // Inativo: some da escolha ao Protocolar, mas continua nos documentos que o usam.
  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
