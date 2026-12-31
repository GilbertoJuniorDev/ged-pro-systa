import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { MembroDaComissao, StatusListagem, TipoItem } from '@ged/types';
import { Department } from './department.entity';
import type { NivelAcesso } from './nivel-acesso';

// Listagem de eliminação. Os itens e os Documentos deles são cópias, feitas quando ela é montada, sem chave
// estrangeira para o Acervo: ficam depois que a execução apaga os originais (ADR 0007).
@Entity('listagens_eliminacao')
export class ListagemEliminacao {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'ano', type: 'int' })
  ano!: number;

  @Column({ name: 'sequencia', type: 'int' })
  sequencia!: number;

  @Column({ name: 'status', type: 'varchar', length: 10 })
  status!: StatusListagem;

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

  @Column({ name: 'montada_por', type: 'uuid', nullable: true })
  montadaPor!: string | null;

  @Column({ name: 'montada_por_nome', type: 'varchar' })
  montadaPorNome!: string;

  @Column({ name: 'montada_em', type: 'timestamptz' })
  montadaEm!: Date;

  // Aprovada ou recusada.
  @Column({ name: 'decidida_por', type: 'uuid', nullable: true })
  decididaPor!: string | null;

  @Column({ name: 'decidida_por_nome', type: 'varchar', nullable: true })
  decididaPorNome!: string | null;

  @Column({ name: 'decidida_em', type: 'timestamptz', nullable: true })
  decididaEm!: Date | null;

  @Column({ name: 'motivo_recusa', type: 'varchar', length: 1000, nullable: true })
  motivoRecusa!: string | null;

  // Copiados da empresa na aprovação.
  @Column({ name: 'comissao', type: 'jsonb', nullable: true })
  comissao!: MembroDaComissao[] | null;

  @Column({ name: 'edital_obrigatorio', type: 'boolean', nullable: true })
  editalObrigatorio!: boolean | null;

  @Column({ name: 'edital_publicado_por_nome', type: 'varchar', nullable: true })
  editalPublicadoPorNome!: string | null;

  @Column({ name: 'edital_publicado_em', type: 'timestamptz', nullable: true })
  editalPublicadoEm!: Date | null;

  // Último dia do prazo, inclusive. Coluna `date`: 'YYYY-MM-DD'.
  @Column({ name: 'edital_ate', type: 'date', nullable: true })
  editalAte!: string | null;

  @Column({ name: 'executada_por', type: 'uuid', nullable: true })
  executadaPor!: string | null;

  @Column({ name: 'executada_por_nome', type: 'varchar', nullable: true })
  executadaPorNome!: string | null;

  @Column({ name: 'executada_em', type: 'timestamptz', nullable: true })
  executadaEm!: Date | null;

  @Column({ name: 'cancelada_por_nome', type: 'varchar', nullable: true })
  canceladaPorNome!: string | null;

  @Column({ name: 'cancelada_em', type: 'timestamptz', nullable: true })
  canceladaEm!: Date | null;

  @OneToMany(() => ListagemItem, (item) => item.listagem)
  itens!: ListagemItem[];
}

@Entity('listagem_itens')
export class ListagemItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'listagem_id', type: 'uuid' })
  listagemId!: string;

  @ManyToOne(() => ListagemEliminacao, (listagem) => listagem.itens, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'listagem_id' })
  listagem!: ListagemEliminacao;

  // Enquanto verdadeira, o item não entra em outra Listagem nem pode mudar.
  @Column({ name: 'em_andamento', type: 'boolean', default: true })
  emAndamento!: boolean;

  @Column({ name: 'ordem', type: 'int' })
  ordem!: number;

  @Column({ name: 'item_tipo', type: 'varchar', length: 10 })
  itemTipo!: TipoItem;

  @Column({ name: 'item_id', type: 'uuid' })
  itemId!: string;

  // A decisão que o pôs aqui. Trocada, a execução não vale mais para ele.
  @Column({ name: 'avaliacao_id', type: 'uuid' })
  avaliacaoId!: string;

  @Column({ name: 'nome', type: 'varchar' })
  nome!: string;

  @Column({ name: 'numero_protocolo', type: 'varchar', length: 11, nullable: true })
  numeroProtocolo!: string | null;

  @Column({ name: 'classe', type: 'varchar' })
  classe!: string;

  @Column({ name: 'temporalidade_versao', type: 'int' })
  temporalidadeVersao!: number;

  // Colunas `date`: 'YYYY-MM-DD'.
  @Column({ name: 'inicio_contagem', type: 'date' })
  inicioContagem!: string;

  @Column({ name: 'cumprido_em', type: 'date' })
  cumpridoEm!: string;

  @Column({ name: 'data_inicial', type: 'date' })
  dataInicial!: string;

  @Column({ name: 'data_final', type: 'date' })
  dataFinal!: string;

  @Column({ name: 'tem_suporte_fisico', type: 'boolean' })
  temSuporteFisico!: boolean;

  @Column({ name: 'metodo_descarte', type: 'varchar', length: 200, nullable: true })
  metodoDescarte!: string | null;

  @OneToMany(() => ListagemDocumento, (documento) => documento.item)
  documentos!: ListagemDocumento[];
}

@Entity('listagem_documentos')
export class ListagemDocumento {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'listagem_item_id', type: 'uuid' })
  listagemItemId!: string;

  @ManyToOne(() => ListagemItem, (item) => item.documentos, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'listagem_item_id' })
  item!: ListagemItem;

  @Column({ name: 'document_id', type: 'uuid' })
  documentId!: string;

  @Column({ name: 'nome', type: 'varchar' })
  nome!: string;

  @Column({ name: 'numero_protocolo', type: 'varchar', length: 11 })
  numeroProtocolo!: string;

  @Column({ name: 'nivel_acesso', type: 'varchar', length: 10 })
  nivelAcesso!: NivelAcesso;

  @Column({ name: 'data_documento', type: 'date' })
  dataDocumento!: string;

  @Column({ name: 'temporalidade_id', type: 'uuid' })
  temporalidadeId!: string;

  @Column({ name: 'arquivo_chave', type: 'varchar' })
  arquivoChave!: string;

  // A linha do Documento saiu do banco.
  @Column({ name: 'eliminado_em', type: 'timestamptz', nullable: true })
  eliminadoEm!: Date | null;

  // O Storage confirmou que apagou o Conteúdo. Eliminado e com esta nula: falta apagar, e a rotina tenta.
  @Column({ name: 'conteudo_apagado_em', type: 'timestamptz', nullable: true })
  conteudoApagadoEm!: Date | null;

  @Column({ name: 'falhas_no_storage', type: 'int', default: 0 })
  falhasNoStorage!: number;

  @Column({ name: 'ultima_falha', type: 'varchar', length: 500, nullable: true })
  ultimaFalha!: string | null;
}
