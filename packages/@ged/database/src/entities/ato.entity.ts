import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { DestinacaoFinal, TipoAto, TipoItem } from '@ged/types';
import { Department } from './department.entity';
import type { NivelAcesso } from './nivel-acesso';

/** Um Documento como estava no ato. */
export interface DocumentoNoAto {
  readonly id: string;
  readonly nome: string;
  readonly numeroProtocolo: string;
  readonly nivelAcesso: NivelAcesso;
}

// Guia de Transferência ou Termo de Recolhimento. Guarda tudo o que o PDF mostra: ele não lê o Acervo.
@Entity('atos')
export class Ato {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tipo', type: 'varchar', length: 15 })
  tipo!: TipoAto;

  @Column({ name: 'ano', type: 'int' })
  ano!: number;

  @Column({ name: 'sequencia', type: 'int' })
  sequencia!: number;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  @ManyToOne(() => Department, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departamento_id' })
  departamento!: Department;

  @Column({ name: 'departamento_nome', type: 'varchar' })
  departamentoNome!: string;

  @Column({ name: 'empresa_nome', type: 'varchar', nullable: true })
  empresaNome!: string | null;

  @Column({ name: 'empresa_cnpj', type: 'varchar', length: 14, nullable: true })
  empresaCnpj!: string | null;

  @Column({ name: 'justificativa', type: 'varchar', length: 1000, nullable: true })
  justificativa!: string | null;

  @Column({ name: 'nova_localizacao', type: 'varchar', length: 255, nullable: true })
  novaLocalizacao!: string | null;

  @Column({ name: 'registrado_por', type: 'uuid', nullable: true })
  registradoPor!: string | null;

  @Column({ name: 'registrado_por_nome', type: 'varchar' })
  registradoPorNome!: string;

  @Column({ name: 'registrado_em', type: 'timestamptz' })
  registradoEm!: Date;

  @OneToMany(() => AtoItem, (item) => item.ato)
  itens!: AtoItem[];
}

@Entity('ato_itens')
export class AtoItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'ato_id', type: 'uuid' })
  atoId!: string;

  @ManyToOne(() => Ato, (ato) => ato.itens, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ato_id' })
  ato!: Ato;

  @Column({ name: 'ordem', type: 'int' })
  ordem!: number;

  // Sem chave estrangeira: a Eliminação pode apagar o item, e o ato continua.
  @Column({ name: 'item_tipo', type: 'varchar', length: 10 })
  itemTipo!: TipoItem;

  @Column({ name: 'item_id', type: 'uuid' })
  itemId!: string;

  @Column({ name: 'nome', type: 'varchar' })
  nome!: string;

  @Column({ name: 'numero_protocolo', type: 'varchar', length: 11, nullable: true })
  numeroProtocolo!: string | null;

  @Column({ name: 'classe', type: 'varchar' })
  classe!: string;

  @Column({ name: 'temporalidade_versao', type: 'int', nullable: true })
  temporalidadeVersao!: number | null;

  // Colunas `date`: 'YYYY-MM-DD'. Nulas se a contagem ainda não tinha começado.
  @Column({ name: 'inicio_contagem', type: 'date', nullable: true })
  inicioContagem!: string | null;

  @Column({ name: 'cumprido_em', type: 'date', nullable: true })
  cumpridoEm!: string | null;

  @Column({ name: 'destinacao', type: 'varchar', length: 20, nullable: true })
  destinacao!: DestinacaoFinal | null;

  @Column({ name: 'antes_do_prazo', type: 'boolean' })
  antesDoPrazo!: boolean;

  @Column({ name: 'localizacao', type: 'varchar', nullable: true })
  localizacao!: string | null;

  @Column({ name: 'documentos', type: 'jsonb' })
  documentos!: DocumentoNoAto[];
}
