import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { DEFAULT_PALETTE } from '@ged/types';

/**
 * AppearanceSetting — singleton entity.
 *
 * Customização visual do sistema (área administrativa autenticada): paleta de
 * cores + logo. Mesmo padrão singleton de `Company` (coluna sentinel `singleton`
 * UNIQUE + CHECK) — projeto é single-tenant, então só existe 1 linha.
 */
@Entity('appearance_settings')
export class AppearanceSetting {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'primary_color', type: 'varchar', length: 7, default: DEFAULT_PALETTE.primaryColor })
  primaryColor!: string;

  @Column({ name: 'secondary_color', type: 'varchar', length: 7, default: DEFAULT_PALETTE.secondaryColor })
  secondaryColor!: string;

  @Column({ name: 'background_color', type: 'varchar', length: 7, default: DEFAULT_PALETTE.backgroundColor })
  backgroundColor!: string;

  @Column({ name: 'use_default_theme', default: false })
  useDefaultTheme!: boolean;

  /** Logo para fundo claro. Sem um dos dois, o outro vale para os dois fundos. */
  @Column({ name: 'logo_path', type: 'varchar', nullable: true })
  logoPath!: string | null;

  @Column({ name: 'logo_mime_type', type: 'varchar', nullable: true })
  logoMimeType!: string | null;

  /** Logo para fundo escuro. */
  @Column({ name: 'logo_dark_path', type: 'varchar', nullable: true })
  logoDarkPath!: string | null;

  @Column({ name: 'logo_dark_mime_type', type: 'varchar', nullable: true })
  logoDarkMimeType!: string | null;

  /** Uma versão para os dois: muda a cada envio ou remoção. */
  @Column({ name: 'logo_version', type: 'int', default: 0 })
  logoVersion!: number;

  /**
   * Coluna sentinel para garantir singleton.
   * Sempre 'X'; UNIQUE + CHECK garantem apenas 1 linha.
   */
  @Column({
    name: 'singleton',
    type: 'char',
    length: 1,
    default: 'X',
    unique: true,
    select: false,
  })
  readonly singleton!: 'X';

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
