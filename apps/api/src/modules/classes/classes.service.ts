import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Department } from '@ged/database';
import { RECUSA_DE_CLASSE } from '@ged/types';
import { codigoPg, VIOLACAO_DE_CHAVE_ESTRANGEIRA } from '../../common/database/codigo-pg';
import { RECUSA_DE_ITEM_NOVO } from '../acesso/acesso';
import type { JwtPayload, RecusaDeClasse, RecusaDeClasseDetails } from '@ged/types';
import { lerAcesso, temNaEmpresa } from '../acesso/acesso';
import type {
  ClasseQueryFilter,
  ClasseRecord,
  CreateClasseData,
  IClasseRepository,
  UpdateClasseData,
} from './interfaces/classe-repository.interface';
import type { ITemporalidadeRepository } from './interfaces/temporalidade-repository.interface';

export const CLASSE_REPOSITORY = 'CLASSE_REPOSITORY';
// Declarado aqui (e reexportado por temporalidades.service) para evitar import circular.
export const TEMPORALIDADE_REPOSITORY = 'TEMPORALIDADE_REPOSITORY';

export interface ClasseView extends ClasseRecord {
  readonly folha: boolean;
}

// Classe validada para receber um Dossiê ou Documento avulso, com a versão vigente da
// Temporalidade a fixar (`null` quando a Classe não tem Temporalidade — no RED é só categoria).
export interface ClassificacaoResolvida {
  readonly classeId: string;
  readonly temporalidadeId: string | null;
}

const CODIGO_DUPLICADO = 'Já existe uma Classe com este código no Plano de Classificação';
const MAX_ANCESTOR_WALK = 100;
const CLASSE_NAO_ENCONTRADA = 'Classe não encontrada';

// Corpo de uma recusa: a mensagem do GED e o código pelo qual a tela a reconhece.
function recusado(
  recusa: RecusaDeClasse,
  message: string,
): { readonly message: string; readonly details: RecusaDeClasseDetails } {
  return { message, details: { recusa } };
}

@Injectable()
export class ClassesService {
  constructor(
    @Inject(CLASSE_REPOSITORY)
    private readonly classeRepository: IClasseRepository,
    @Inject(TEMPORALIDADE_REPOSITORY)
    private readonly temporalidadeRepository: ITemporalidadeRepository,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // null = sem restrição, para quem mantém o plano ou acessa todos os departamentos; senão, os
  // departamentos em que a pessoa tem perfil.
  private async resolveAllowedDepartamentos(user: JwtPayload): Promise<readonly string[] | null> {
    const acesso = await lerAcesso(this.dataSource.manager, user.sub);
    if (!acesso) return [];
    const veTodas =
      temNaEmpresa(acesso, 'GERENCIAR_CLASSIFICACAO') || temNaEmpresa(acesso, 'ACESSAR_TODOS_DEPARTAMENTOS');
    return veTodas ? null : [...acesso.departamentos.keys()];
  }

  async findAll(
    filter: Pick<ClasseQueryFilter, 'departamentoId'>,
    user: JwtPayload,
  ): Promise<ClasseView[]> {
    const allowed = await this.resolveAllowedDepartamentos(user);
    if (allowed && filter.departamentoId && !allowed.includes(filter.departamentoId)) {
      throw new ForbiddenException('Departamento fora do seu escopo');
    }
    const escopo: ClasseQueryFilter | null = filter.departamentoId
      ? { departamentoId: filter.departamentoId }
      : allowed
        ? { allowedDepartamentoIds: allowed }
        : null;
    const [all, filtered] = await Promise.all([
      this.classeRepository.findAll(),
      escopo ? this.classeRepository.findAll(escopo) : null,
    ]);
    // `folha` olha o plano inteiro: uma Classe mãe continua não-folha mesmo que suas
    // filhas fiquem de fora do filtro por departamento.
    const maes = new Set(all.map((c) => c.classeMaeId));
    return (filtered ?? all).map((c) => ({ ...c, folha: !maes.has(c.id) }));
  }

  // `user` opcional: o caminho de escrita (já restrito por @ExigePermissao) carrega a Classe
  // sem checagem de escopo; na leitura, Classe restrita fora do escopo responde 404.
  async findOne(id: string, user?: JwtPayload): Promise<ClasseView> {
    const classe = await this.classeRepository.findById(id);
    if (!classe) {
      throw new NotFoundException(recusado(RECUSA_DE_CLASSE.NAO_ENCONTRADA, CLASSE_NAO_ENCONTRADA));
    }
    if (user && classe.departamentoIds.length > 0) {
      const allowed = await this.resolveAllowedDepartamentos(user);
      if (allowed && !classe.departamentoIds.some((d) => allowed.includes(d))) {
        throw new NotFoundException(recusado(RECUSA_DE_CLASSE.NAO_ENCONTRADA, CLASSE_NAO_ENCONTRADA));
      }
    }
    return this.toView(classe);
  }

  async create(data: CreateClasseData): Promise<ClasseView> {
    await this.assertCodigoLivre(data.codigo);
    if (data.classeMaeId) {
      await this.assertMaeValida(data.classeMaeId);
    }
    await this.assertDepartamentosValidos(data.departamentoIds);
    return this.toView(await this.classeRepository.create(data));
  }

  async update(id: string, data: UpdateClasseData): Promise<ClasseView> {
    const current = await this.findOne(id);
    if (data.codigo !== undefined && data.codigo !== current.codigo) {
      await this.assertCodigoLivre(data.codigo, id);
    }
    if (data.classeMaeId && data.classeMaeId !== current.classeMaeId) {
      await this.assertMaeValida(data.classeMaeId);
      await this.assertSemCiclo(id, data.classeMaeId);
    }
    await this.assertDepartamentosValidos(data.departamentoIds, current.departamentoIds);
    return this.toView(await this.classeRepository.update(id, data));
  }

  async remove(id: string): Promise<void> {
    const classe = await this.findOne(id);
    if (!classe.folha) {
      throw new ConflictException(
        recusado(RECUSA_DE_CLASSE.TEM_FILHAS, 'Não é possível remover: a Classe tem Classes filhas'),
      );
    }
    if ((await this.temporalidadeRepository.countByClasse(id)) > 0) {
      throw new ConflictException(
        recusado(RECUSA_DE_CLASSE.TEM_TEMPORALIDADE, 'Não é possível remover: a Classe tem Temporalidade publicada'),
      );
    }
    try {
      await this.classeRepository.delete(id);
    } catch (error) {
      if (codigoPg(error) === VIOLACAO_DE_CHAVE_ESTRANGEIRA) {
        throw new ConflictException(
          recusado(
            RECUSA_DE_CLASSE.EM_USO,
            'Não é possível remover: existem Dossiês ou Documentos nesta Classe',
          ),
        );
      }
      throw error;
    }
  }

  // Regra única de classificação: Classe existente, folha e disponível ao departamento.
  async resolverClassificacao(
    classeId: string,
    departamentoId: string,
  ): Promise<ClassificacaoResolvida> {
    const classe = await this.classeRepository.findById(classeId);
    if (!classe) {
      throw new BadRequestException(CLASSE_NAO_ENCONTRADA);
    }
    if ((await this.classeRepository.countFilhas(classeId)) > 0) {
      throw new BadRequestException('Só Classe folha recebe Dossiês e Documentos');
    }
    if (classe.departamentoIds.length > 0 && !classe.departamentoIds.includes(departamentoId)) {
      throw new BadRequestException('A Classe não está disponível para este departamento');
    }
    return { classeId, temporalidadeId: await this.temporalidadeVigente(classeId) };
  }

  // Versão vigente = a última publicada (versões são imutáveis e crescentes).
  async temporalidadeVigente(classeId: string): Promise<string | null> {
    const [vigente] = await this.temporalidadeRepository.findByClasse(classeId);
    return vigente?.id ?? null;
  }

  private async toView(classe: ClasseRecord): Promise<ClasseView> {
    const filhas = await this.classeRepository.countFilhas(classe.id);
    return { ...classe, folha: filhas === 0 };
  }

  private async assertMaeValida(maeId: string): Promise<void> {
    const mae = await this.classeRepository.findById(maeId);
    if (!mae) {
      throw new BadRequestException(
        recusado(RECUSA_DE_CLASSE.MAE_NAO_ENCONTRADA, 'Classe mãe não encontrada'),
      );
    }
    // Regra de folha: uma Classe com Temporalidade não pode ganhar filhas.
    if ((await this.temporalidadeRepository.countByClasse(maeId)) > 0) {
      throw new BadRequestException(
        recusado(
          RECUSA_DE_CLASSE.MAE_COM_TEMPORALIDADE,
          'A Classe mãe tem Temporalidade; só Classe folha pode ter Temporalidade',
        ),
      );
    }
  }

  private async assertSemCiclo(id: string, novaMaeId: string): Promise<void> {
    let ancestorId: string | null = novaMaeId;
    for (let i = 0; ancestorId; i += 1) {
      if (i >= MAX_ANCESTOR_WALK) {
        throw new Error('Limite de profundidade excedido no Plano de Classificação');
      }
      if (ancestorId === id) {
        throw new BadRequestException(
          recusado(RECUSA_DE_CLASSE.CICLO, 'Referência circular no Plano de Classificação'),
        );
      }
      const ancestor: ClasseRecord | null = await this.classeRepository.findById(ancestorId);
      ancestorId = ancestor?.classeMaeId ?? null;
    }
  }

  private async assertCodigoLivre(codigo: string, ignorarId?: string): Promise<void> {
    const existing = await this.classeRepository.findByCodigo(codigo);
    if (existing && existing.id !== ignorarId) {
      throw new ConflictException(recusado(RECUSA_DE_CLASSE.CODIGO_DUPLICADO, CODIGO_DUPLICADO));
    }
  }

  // Um departamento inativo continua nas Classes que já o tinham, e não entra em mais nenhuma.
  private async assertDepartamentosValidos(
    ids: readonly string[] | undefined,
    jaTinha: readonly string[] = [],
  ): Promise<void> {
    if (!ids || ids.length === 0) {
      return;
    }
    const encontrados = await this.departmentRepo.count({ where: { id: In([...ids]) } });
    if (encontrados !== ids.length) {
      throw new BadRequestException('Departamento não encontrado');
    }
    const novos = ids.filter((id) => !jaTinha.includes(id));
    if (novos.length > 0 && (await this.departmentRepo.existsBy({ id: In(novos), isActive: false }))) {
      throw new BadRequestException(RECUSA_DE_ITEM_NOVO);
    }
  }
}
