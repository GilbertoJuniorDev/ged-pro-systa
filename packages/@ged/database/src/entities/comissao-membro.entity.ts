import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

// Membro da Comissão de avaliação: só o nome nos termos, sem ligação com usuário nem permissão.
@Entity('comissao_membros')
export class ComissaoMembro {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'company_id', type: 'uuid' })
  companyId!: string;

  @Column({ name: 'ordem', type: 'int' })
  ordem!: number;

  @Column({ name: 'nome', type: 'varchar', length: 150 })
  nome!: string;

  @Column({ name: 'cargo', type: 'varchar', length: 150 })
  cargo!: string;
}
