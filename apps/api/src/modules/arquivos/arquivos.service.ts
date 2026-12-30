import { hojeNoFusoDaInstancia } from '@ged/utils';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { Arquivo, NivelAcesso, SuporteArquivo } from '@ged/database';
import { ARQUIVO_STATUS, Department, NIVEL_ACESSO, SUPORTE_ARQUIVO } from '@ged/database';
import type {
  AcaoNoArquivo,
  ArquivosIndicadoresDto,
  DepartamentoAdicionalDto,
  DepartamentoAdicionalInput,
  JwtPayload,
} from '@ged/types';
import {
  departamentosQueVe,
  estaInativo,
  RECUSA_DE_ITEM_NOVO,
  RECUSA_SO_LEITURA,
  temEmAlgumDepartamento,
  type Acesso,
} from '../acesso/acesso';
import { acoesNoArquivo, podeNoArquivo, type ArquivoNoAcesso } from '../acesso/acesso-ao-arquivo-e-dossie';
import { ContaAtualService } from '../acesso/conta-atual.service';
import {
  adicionaisPedidos,
  entraEmInativo,
  mesmosAdicionais,
  type AdicionalNoAcesso,
} from '../acesso/departamentos-adicionais';
import { NIVEIS_CONFIDENCIAIS } from '../nivel-acesso/nivel-acesso';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import { ClassesService } from '../classes/classes.service';
import { EnderecamentoService } from '../enderecamento/enderecamento.service';
import type { AlteracaoNivelAcesso } from '../nivel-acesso/nivel-acesso-cascata.service';
import { CreateArquivoUseCase } from './use-cases/create-arquivo.use-case';
import type {
  FixacaoTemporalidade,
  IArquivoRepository,
  ArquivoQueryFilter,
  ConsultaDeArquivos,
  DepartamentoParaCompartilhar,
  DossiesNoArquivo,
  PaginatedArquivos,
  ResponsavelArquivo,
} from './interfaces/arquivo-repository.interface';

export const ARQUIVO_REPOSITORY = 'ARQUIVO_REPOSITORY';

export interface CreateArquivoInput {
  readonly nome: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  // Ausente = quem cadastra responde pelo Arquivo.
  readonly responsavelId?: string | null;
  // Ausente = hoje.
  readonly dataAbertura?: string;
  readonly departamentoId: string;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly nivelAcesso?: NivelAcesso;
}

export interface UpdateArquivoInput {
  readonly nome?: string;
  readonly descricao?: string | null;
  readonly enderecamentoId?: string | null;
  readonly suporte?: SuporteArquivo;
  readonly responsavelId?: string | null;
  readonly dataAbertura?: string;
  readonly departamentosAdicionais?: readonly DepartamentoAdicionalInput[];
  readonly nivelAcesso?: NivelAcesso;
}

export interface ArquivoListFilter extends Omit<ArquivoQueryFilter, 'enderecamentoIds'> {
  // Local do Endereçamento: lista o que está guardado nele e nos sublocais.
  readonly enderecamentoId?: string;
}

export interface ArquivoAtualizado {
  readonly arquivo: Arquivo;
  // Dossiês e documentos cujo Nível de acesso subiu junto com o arquivo (para a auditoria).
  readonly alteracoesEmCascata: readonly AlteracaoNivelAcesso[];
}

const RECUSA: Readonly<Record<AcaoNoArquivo, string>> = {
  GERENCIAR_ARQUIVOS: 'Você não tem permissão para gerenciar os arquivos deste departamento',
  REMOVER: 'Só quem gerencia os arquivos do departamento dono pode remover este arquivo',
  MUDAR_DEPARTAMENTOS: 'Só quem gerencia os arquivos do departamento dono pode mudar os departamentos adicionais',
  GERENCIAR_NIVEL_ACESSO: 'Você não tem permissão para gerenciar o nível de acesso deste arquivo',
};

@Injectable()
export class ArquivosService {
  constructor(
    @Inject(ARQUIVO_REPOSITORY)
    private readonly arquivoRepository: IArquivoRepository,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    private readonly createArquivoUseCase: CreateArquivoUseCase,
    private readonly nivelAcessoCascata: NivelAcessoCascataService,
    private readonly classesService: ClassesService,
    private readonly enderecamentoService: EnderecamentoService,
    private readonly contaAtual: ContaAtualService,
  ) {}

  async findAll(listFilter: ArquivoListFilter, user: JwtPayload): Promise<PaginatedArquivos> {
    return this.arquivoRepository.findAll(await this.filtroComAcesso(listFilter, user));
  }

  // Totais gerais dos filtros da lista (ver ArquivosIndicadoresDto): cada um é a contagem do
  // filtro que a lista recebe quando o usuário o escolhe, então um nunca diverge da outra.
  async indicadores(listFilter: ArquivoListFilter, user: JwtPayload): Promise<ArquivosIndicadoresDto> {
    const filter = await this.filtroComAcesso(listFilter, user);
    const [abertos, encerrados, confidenciais] = await Promise.all([
      this.arquivoRepository.count({ ...filter, status: ARQUIVO_STATUS.ABERTO }),
      this.arquivoRepository.count({ ...filter, status: ARQUIVO_STATUS.ENCERRADO }),
      this.arquivoRepository.count({ ...filter, nivelAcesso: NIVEIS_CONFIDENCIAIS }),
    ]);
    return { total: abertos + encerrados, abertos, encerrados, confidenciais };
  }

  // Acrescenta aos filtros quem pede: lista e indicadores só trazem o que a pessoa vê.
  private async filtroComAcesso(
    { enderecamentoId, ...rest }: ArquivoListFilter,
    user: JwtPayload,
  ): Promise<ConsultaDeArquivos> {
    const [acesso, enderecamentoIds] = await Promise.all([
      this.contaAtual.acesso(user),
      enderecamentoId ? this.enderecamentoService.idsDaSubarvore(enderecamentoId) : undefined,
    ]);
    return { ...rest, acesso, ...(enderecamentoIds && { enderecamentoIds }) };
  }

  /** O que a pessoa pode fazer em cada Arquivo, dados os seus departamentos adicionais (`acoes`). */
  async acoesPara(
    user: JwtPayload,
  ): Promise<(arquivo: Arquivo, departamentosAdicionais: readonly AdicionalNoAcesso[]) => readonly AcaoNoArquivo[]> {
    const acesso = await this.contaAtual.acesso(user);
    return ({ departamentoId }, departamentosAdicionais) =>
      acoesNoArquivo(acesso, { departamentoId, departamentosAdicionais });
  }

  async findOne(id: string, user: JwtPayload): Promise<Arquivo> {
    return this.carregarPara(() => [], id, await this.contaAtual.acesso(user));
  }

  // Quem não vê recebe 404, como se ele não existisse; quem vê, mas não pode fazer tudo isto, 403.
  private async carregarPara(
    acoesDe: (arquivo: Arquivo, departamentosAdicionais: readonly AdicionalNoAcesso[]) => readonly AcaoNoArquivo[],
    id: string,
    acesso: Acesso,
  ): Promise<Arquivo> {
    const arquivo = await this.carregar(id);
    const { departamentoId } = arquivo;
    const departamentosAdicionais = await this.arquivoRepository.findAdicionais(arquivo.id);
    if (!podeNoArquivo(acesso, 'VISUALIZAR', { departamentoId, departamentosAdicionais })) {
      throw new NotFoundException('Arquivo não encontrado');
    }
    exigir(acoesDe(arquivo, departamentosAdicionais), { departamentoId, departamentosAdicionais }, acesso);
    return arquivo;
  }

  private async carregar(id: string): Promise<Arquivo> {
    const arquivo = await this.arquivoRepository.findById(id);
    if (!arquivo) throw new NotFoundException('Arquivo não encontrado');
    return arquivo;
  }

  // Quem não acessa todos os departamentos só escolhe entre os colegas dos seus: a lista não expõe
  // as demais pessoas.
  async findResponsaveisDisponiveis(user: JwtPayload): Promise<ResponsavelArquivo[]> {
    const permitidos = departamentosQueVe(await this.acessoDeQuemGerencia(user));
    return this.arquivoRepository.findResponsaveisDisponiveis(permitidos);
  }

  // Os ativos, para compartilhar um Arquivo com eles.
  async findDepartamentosParaCompartilhar(user: JwtPayload): Promise<DepartamentoParaCompartilhar[]> {
    await this.acessoDeQuemGerencia(user);
    const departamentos = await this.departmentRepository.find({ where: { isActive: true }, order: { nome: 'ASC' } });
    return departamentos.map(({ id, nome }) => ({ id, nome }));
  }

  // As opções dos formulários são de quem gerencia os Arquivos de algum departamento.
  private async acessoDeQuemGerencia(user: JwtPayload): Promise<Acesso> {
    const acesso = await this.contaAtual.acesso(user);
    if (!temEmAlgumDepartamento(acesso, 'GERENCIAR_ARQUIVOS')) {
      throw new ForbiddenException('Você não tem permissão para gerenciar arquivos');
    }
    return acesso;
  }

  private async assertLocalEResponsavel(
    data: { readonly enderecamentoId?: string | null; readonly responsavelId?: string | null },
    acesso: Acesso,
  ): Promise<void> {
    if (data.enderecamentoId) {
      await this.enderecamentoService.assertExiste(data.enderecamentoId);
    }
    if (!data.responsavelId) return;
    if (!(await this.arquivoRepository.findResponsavel(data.responsavelId, departamentosQueVe(acesso)))) {
      throw new BadRequestException('Responsável não encontrado, inativo ou fora dos seus departamentos');
    }
  }

  findAdicionais(id: string): Promise<DepartamentoAdicionalDto[]> {
    return this.arquivoRepository.findAdicionais(id);
  }

  findAdicionaisByArquivos(ids: readonly string[]): Promise<Map<string, DepartamentoAdicionalDto[]>> {
    return this.arquivoRepository.findAdicionaisByArquivos(ids);
  }

  // Com departamento, `visiveis` é o total da lista de Dossiês do Arquivo nesse departamento.
  // `temDossies` não muda: Remover depende dos Dossiês de todos.
  async countDossiesByArquivo(
    ids: readonly string[],
    user: JwtPayload,
    departamentoId?: string,
  ): Promise<Map<string, DossiesNoArquivo>> {
    return this.arquivoRepository.countDossiesByArquivo(ids, await this.contaAtual.acesso(user), departamentoId);
  }

  async create(dados: CreateArquivoInput, user: JwtPayload): Promise<Arquivo> {
    const departamentoId = dados.departamentoId.toLowerCase();
    const data = {
      ...dados,
      departamentoId,
      departamentosAdicionais: adicionaisPedidos(dados.departamentosAdicionais ?? [], departamentoId, []),
    };
    const acesso = await this.contaAtual.acesso(user);
    exigir(
      ['GERENCIAR_ARQUIVOS', ...nivelEscolhido(data.nivelAcesso, NIVEL_ACESSO.RESTRITO)],
      { departamentoId, departamentosAdicionais: [] },
      acesso,
    );
    const responsavelId = data.responsavelId === undefined ? user.sub : data.responsavelId;
    assertNadaEntraEmInativo(acesso, data.departamentosAdicionais, []);
    await this.assertLocalEResponsavel(
      { enderecamentoId: data.enderecamentoId, responsavelId },
      acesso,
    );
    const criado = await this.createArquivoUseCase.execute({
      ...data,
      enderecamentoId: data.enderecamentoId ?? null,
      suporte: data.suporte ?? SUPORTE_ARQUIVO.FISICO,
      responsavelId,
      dataAbertura: data.dataAbertura ?? hojeNoFusoDaInstancia(),
    });
    // Recarrega com o responsável, para a resposta.
    return this.carregar(criado.id);
  }

  async update(id: string, data: UpdateArquivoInput, user: JwtPayload): Promise<ArquivoAtualizado> {
    const acesso = await this.contaAtual.acesso(user);
    // Antes de qualquer escrita: falte uma permissão, nada do pedido é aplicado.
    const current = await this.carregarPara(
      (arquivo, adicionais) => acoesExigidas(data, arquivo, adicionais),
      id,
      acesso,
    );
    if (current.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Arquivo encerrado: reabra o arquivo para alterá-lo');
    }
    await this.assertLocalEResponsavel(data, acesso);

    const { departamentosAdicionais, nivelAcesso, ...scalar } = data;
    const atuais = await this.arquivoRepository.findAdicionais(current.id);
    assertNadaEntraEmInativo(acesso, departamentosAdicionais ?? [], atuais);

    if (departamentosAdicionais !== undefined) {
      const pedidos = adicionaisPedidos(departamentosAdicionais ?? [], current.departamentoId, atuais);
      if (!mesmosAdicionais(pedidos, atuais)) await this.gravarAdicionais(current.id, pedidos);
    }

    const hasScalarChanges = Object.values(scalar).some((value) => value !== undefined);
    const arquivo = hasScalarChanges
      ? await this.arquivoRepository.update(current.id, scalar)
      : await this.carregar(current.id);

    const nivelAlvo = nivelAcesso ?? current.nivelAcesso;
    if (nivelAlvo === current.nivelAcesso) {
      return { arquivo, alteracoesEmCascata: [] };
    }
    const alteracoesEmCascata = await this.nivelAcessoCascata.aplicarAoArquivo(current.id, nivelAlvo);
    return { arquivo: await this.carregar(current.id), alteracoesEmCascata };
  }

  private async gravarAdicionais(id: string, adicionais: readonly AdicionalNoAcesso[]): Promise<void> {
    const ids = adicionais.map(({ departamentoId }) => departamentoId);
    if (ids.length > 0) {
      const found = await this.departmentRepository.find({ where: { id: In(ids) } });
      if (found.length !== ids.length) {
        throw new BadRequestException('Um ou mais departamentos vinculados não foram encontrados');
      }
    }
    await this.arquivoRepository.syncAdicionais(id, adicionais);
  }

  // Encerrar o Arquivo vale como encerramento dos seus Dossiês ainda abertos: inicia a
  // contagem por ENCERRAMENTO_DOSSIE e fixa nos documentos da Fase Corrente a versão
  // vigente da Temporalidade da Classe de cada Dossiê.
  async encerrar(id: string, user: JwtPayload): Promise<Arquivo> {
    const current = await this.carregarPara(() => ['GERENCIAR_ARQUIVOS'], id, await this.contaAtual.acesso(user));
    if (current.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Arquivo já está encerrado');
    }
    const dossies = await this.arquivoRepository.findDossiesAbertos(current.id);
    const fixacoes: FixacaoTemporalidade[] = [];
    for (const dossie of dossies) {
      if (!dossie.classeId) continue;
      const temporalidadeId = await this.classesService.temporalidadeVigente(dossie.classeId);
      if (temporalidadeId) fixacoes.push({ dossieId: dossie.id, temporalidadeId });
    }
    return this.arquivoRepository.encerrar(current.id, {
      dataEncerramento: new Date(),
      encerradoPorId: user.sub,
      fixacoes,
    });
  }

  // Reabrir cancela a contagem; só vale enquanto todos os documentos estão na Corrente.
  async reabrir(id: string, user: JwtPayload): Promise<Arquivo> {
    const current = await this.carregarPara(() => ['GERENCIAR_ARQUIVOS'], id, await this.contaAtual.acesso(user));
    if (current.status === ARQUIVO_STATUS.ABERTO) {
      throw new ConflictException('Arquivo já está aberto');
    }
    if (await this.arquivoRepository.temDocumentoForaDaFaseCorrente(current.id)) {
      // Não diz quais nem por quê: podem ser Documentos que a pessoa não vê.
      throw new ConflictException('Este Arquivo guarda itens que não deixam reabri-lo');
    }
    return this.arquivoRepository.update(current.id, {
      status: ARQUIVO_STATUS.ABERTO,
      dataEncerramento: null,
      encerradoPorId: null,
    });
  }

  async remove(id: string, user: JwtPayload): Promise<void> {
    const acesso = await this.contaAtual.acesso(user);
    const arquivo = await this.carregarPara(() => ['REMOVER'], id, acesso);
    if (await this.arquivoRepository.temDocumentoOculto(arquivo.id, acesso)) {
      throw new ConflictException('Este Arquivo guarda itens que você não pode excluir');
    }
    try {
      await this.arquivoRepository.delete(arquivo.id);
    } catch (error) {
      if ((error as { code?: string }).code === '23503') {
        throw new ConflictException('Este Arquivo tem Dossiês. Mova ou remova os Dossiês antes.');
      }
      throw error;
    }
  }
}

function exigir(acoes: readonly AcaoNoArquivo[], arquivo: ArquivoNoAcesso, acesso: Acesso): void {
  const falta = acoes.find((acao) => !podeNoArquivo(acesso, acao, arquivo));
  if (falta === undefined) return;
  throw new ForbiddenException(estaInativo(acesso, arquivo.departamentoId) ? RECUSA_SO_LEITURA : RECUSA[falta]);
}

function assertNadaEntraEmInativo(
  acesso: Acesso,
  pedidos: readonly DepartamentoAdicionalInput[],
  atuais: readonly AdicionalNoAcesso[],
): void {
  if (entraEmInativo(acesso, pedidos, atuais)) throw new BadRequestException(RECUSA_DE_ITEM_NOVO);
}

function nivelEscolhido(nivel: NivelAcesso | null | undefined, atual: NivelAcesso): readonly AcaoNoArquivo[] {
  return (nivel ?? atual) === atual ? [] : ['GERENCIAR_NIVEL_ACESSO'];
}

// Cada parte do pedido, a sua permissão. O nível e os departamentos (com o tipo de cada um) enviados como
// já estão não exigem nada.
function acoesExigidas(
  { nivelAcesso, departamentosAdicionais, ...dados }: UpdateArquivoInput,
  atual: Arquivo,
  adicionais: readonly AdicionalNoAcesso[],
): readonly AcaoNoArquivo[] {
  const edita = Object.values(dados).some((valor) => valor !== undefined);
  const mudaDepartamentos =
    departamentosAdicionais !== undefined &&
    !mesmosAdicionais(adicionaisPedidos(departamentosAdicionais ?? [], atual.departamentoId, adicionais), adicionais);
  const exigidas: readonly AcaoNoArquivo[] = [
    ...(edita ? (['GERENCIAR_ARQUIVOS'] as const) : []),
    ...(mudaDepartamentos ? (['MUDAR_DEPARTAMENTOS'] as const) : []),
    ...nivelEscolhido(nivelAcesso, atual.nivelAcesso),
  ];
  return exigidas.length > 0 ? exigidas : ['GERENCIAR_ARQUIVOS'];
}
