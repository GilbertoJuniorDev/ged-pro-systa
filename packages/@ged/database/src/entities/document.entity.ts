import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { Fundamento } from '@ged/types';
import { Department } from './department.entity';
import { Dossie } from './dossie.entity';
import { Classe } from './classe.entity';
import { Temporalidade } from './temporalidade.entity';
import { TipoDocumental } from './tipo-documental.entity';
import { User } from './user.entity';

import { NIVEL_ACESSO, type NivelAcesso } from './nivel-acesso';

export { NIVEL_ACESSO, type NivelAcesso };

export const DOCUMENT_FASE = {
  CORRENTE: 'CORRENTE',
  INTERMEDIARIA: 'INTERMEDIARIA',
  PERMANENTE: 'PERMANENTE',
} as const;

export type DocumentFase = (typeof DOCUMENT_FASE)[keyof typeof DOCUMENT_FASE];

// Origem do Documento: nasceu digital ou é a digitalização de um original físico.
export const ORIGEM_DOCUMENTO = {
  NATO_DIGITAL: 'NATO_DIGITAL',
  DIGITALIZADO: 'DIGITALIZADO',
} as const;

export type OrigemDocumento = (typeof ORIGEM_DOCUMENTO)[keyof typeof ORIGEM_DOCUMENTO];

@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'nome' })
  nome!: string;

  @Column({ name: 'descricao', type: 'varchar', nullable: true })
  descricao!: string | null;

  @Column({ name: 'validade', type: 'date', nullable: true })
  validade!: Date | null;

  @Column({
    name: 'nivel_acesso',
    type: 'enum',
    enum: ['PUBLICO', 'RESTRITO', 'SIGILOSO'],
    default: NIVEL_ACESSO.RESTRITO,
  })
  nivelAcesso!: NivelAcesso;

  // Por que é Restrito ou Sigiloso. Nulo no Público, nos anteriores ao Fundamento e nos que a cascata do
  // Dossiê ou do Arquivo fechou.
  @Column({ name: 'fundamento', type: 'varchar', length: 40, nullable: true })
  fundamento!: Fundamento | null;

  // Só com o Fundamento "Outro".
  @Column({ name: 'fundamento_texto', type: 'varchar', length: 200, nullable: true })
  fundamentoTexto!: string | null;

  @Column({ name: 'departamento_id', type: 'uuid', nullable: true })
  departamentoId!: string | null;

  @ManyToOne(() => Department, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'departamento_id' })
  departamento!: Department | null;

  // Classe própria só para Documento avulso; em Dossiê vale a Classe do Dossiê.
  @Column({ name: 'classe_id', type: 'uuid', nullable: true })
  classeId!: string | null;

  @ManyToOne(() => Classe, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'classe_id' })
  classe!: Classe | null;

  // Dia em que perdeu a Classe que tinha (saiu do Dossiê, ou ele foi removido). Nula se nunca
  // teve: aí conta a data em que foi protocolado.
  @Column({ name: 'sem_classe_desde', type: 'date', nullable: true })
  semClasseDesde!: Date | null;

  // Versão da Temporalidade aplicada ao Documento.
  @Column({ name: 'temporalidade_id', type: 'uuid', nullable: true })
  temporalidadeId!: string | null;

  @ManyToOne(() => Temporalidade, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'temporalidade_id' })
  temporalidade!: Temporalidade | null;

  @Column({ name: 'dossie_id', type: 'uuid', nullable: true })
  dossieId!: string | null;

  @ManyToOne(() => Dossie, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'dossie_id' })
  dossie!: Dossie | null;

  @Column({
    name: 'fase',
    type: 'enum',
    enum: ['CORRENTE', 'INTERMEDIARIA', 'PERMANENTE'],
    default: DOCUMENT_FASE.CORRENTE,
  })
  fase!: DocumentFase;

  // Desde quando o Documento está na Fase atual. Fase só muda por ato humano auditado
  // (transferir, recolher); o histórico de Fases fica na auditoria.
  @Column({ name: 'fase_desde', type: 'date' })
  faseDesde!: Date;

  // AAAA/NNNNNN, sequencial na instância e reiniciado a cada ano (protocolo_sequencias).
  @Column({ name: 'numero_protocolo', type: 'varchar', length: 11, unique: true })
  numeroProtocolo!: string;

  // SHA-256 (hex) do Conteúdo, calculado pela API ao Protocolar. Nulo só em documento
  // antigo ainda não alcançado pela rotina de backfill.
  @Column({ name: 'hash_sha256', type: 'char', length: 64, nullable: true })
  hashSha256!: string | null;

  // Data do documento (distinta da data em que foi protocolado) — evento de início
  // DATA_DOCUMENTO da Temporalidade.
  @Column({ name: 'data_documento', type: 'date' })
  dataDocumento!: Date;

  // Obrigatória em novos documentos; nula nos antigos ("não informado").
  @Column({ name: 'origem', type: 'enum', enum: ['NATO_DIGITAL', 'DIGITALIZADO'], nullable: true })
  origem!: OrigemDocumento | null;

  // Obrigatório em novos documentos; nulo nos antigos ("não informado").
  @Column({ name: 'tipo_documental_id', type: 'uuid', nullable: true })
  tipoDocumentalId!: string | null;

  @ManyToOne(() => TipoDocumental, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'tipo_documental_id' })
  tipoDocumental!: TipoDocumental | null;

  @Column({ name: 'interessado_nome', type: 'varchar', length: 200, nullable: true })
  interessadoNome!: string | null;

  // CPF (11) ou CNPJ (14), só dígitos.
  @Column({ name: 'interessado_documento', type: 'varchar', length: 14, nullable: true })
  interessadoDocumento!: string | null;

  @Column({ name: 'arquivo_nome' })
  arquivoNome!: string;

  @Column({ name: 'arquivo_chave' })
  arquivoChave!: string;

  @Column({ name: 'arquivo_mime_type' })
  arquivoMimeType!: string;

  @Column({ name: 'arquivo_tamanho', type: 'int' })
  arquivoTamanho!: number;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ name: 'destaque', default: false })
  destaque!: boolean;

  @Column({ name: 'exige_cadastro', default: false })
  exigeCadastro!: boolean;

  // Autor do upload. É o que mantém um documento não classificado
  // (departamento_id NULL) visível ao próprio autor (`acesso-ao-documento.ts`, na API).
  @Column({ name: 'criado_por', type: 'uuid', nullable: true })
  criadoPor!: string | null;

  // Carregado só pela listagem, com id e nome. Nulo quando o usuário foi removido (a FK zera
  // `criado_por`) ou em documento anterior ao registro do autor.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'criado_por' })
  autor?: User | null;

  // Lixeira: preenchido = excluído, fora de listas, busca, dashboard e portal; restaurável
  // até a purga definitiva (30 dias depois), que apaga a linha e o Conteúdo no Storage.
  @Column({ name: 'excluido_em', type: 'timestamptz', nullable: true })
  excluidoEm!: Date | null;

  @Column({ name: 'motivo_exclusao', type: 'varchar', length: 500, nullable: true })
  motivoExclusao!: string | null;

  @Column({ name: 'excluido_por', type: 'uuid', nullable: true })
  excluidoPor!: string | null;

  // Exclusão pendente (GED): pedido de exclusão de documento protocolado por erro, à espera
  // da aprovação de outro usuário. Os três juntos — preenchidos ao pedir, limpos ao aprovar,
  // recusar ou cancelar (histórico na auditoria).
  @Column({ name: 'exclusao_solicitada_em', type: 'timestamptz', nullable: true })
  exclusaoSolicitadaEm!: Date | null;

  @Column({ name: 'exclusao_solicitada_por', type: 'uuid', nullable: true })
  exclusaoSolicitadaPor!: string | null;

  @Column({ name: 'motivo_exclusao_solicitada', type: 'varchar', length: 500, nullable: true })
  motivoExclusaoSolicitada!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
