import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Arquivo, Dossie, NivelAcesso } from '@ged/database';
import { assertInteressadoComNome } from '../../common/validators/cpf-cnpj';
import {
  ARQUIVO_STATUS,
  Department,
  DOSSIE_STATUS,
  MODO_USO,
  NIVEL_ACESSO,
} from '@ged/database';
import { IMPEDIMENTO_CLASSIFICACAO } from '@ged/types';
import type { AcaoNoDossie, DossiesIndicadoresDto, ImpedimentoClassificacao, JwtPayload } from '@ged/types';
import { estaInativo, RECUSA_SO_LEITURA, type Acesso } from '../acesso/acesso';
import { acoesNoDossie, podeNoArquivo, podeNoDossie } from '../acesso/acesso-ao-arquivo-e-dossie';
import { ContaAtualService } from '../acesso/conta-atual.service';
import { ARQUIVO_REPOSITORY } from '../arquivos/arquivos.service';
import type { IArquivoRepository } from '../arquivos/interfaces/arquivo-repository.interface';
import { ClassesService } from '../classes/classes.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';
import { hojeComoData } from '../../common/datas/data-civil';
import {
  DOSSIE_NO_ARQUIVO,
  assertNaoMenosRestritoQueOPai,
  maisRestrito,
} from '../nivel-acesso/nivel-acesso';
import { NivelAcessoCascataService } from '../nivel-acesso/nivel-acesso-cascata.service';
import type { AlteracaoNivelAcesso } from '../nivel-acesso/nivel-acesso-cascata.service';
import type {
  IDossieRepository,
  DossieQueryFilter,
  PaginatedDossies,
  CreateDossieData,
  UpdateDossieData,
} from './interfaces/dossie-repository.interface';

export const DOSSIE_REPOSITORY = 'DOSSIE_REPOSITORY';

// Classe é tratada à parte do update simples: trocar a Classe reclassifica os documentos.
export interface UpdateDossieInput extends UpdateDossieData {
  readonly classeId?: string;
  readonly nivelAcesso?: NivelAcesso;
}

const RECUSA: Readonly<Record<AcaoNoDossie, string>> = {
  GERENCIAR_DOSSIES: 'Você não tem permissão para gerenciar os dossiês deste departamento',
  CLASSIFICAR: 'Você não tem permissão para classificar este dossiê',
  GERENCIAR_NIVEL_ACESSO: 'Você não tem permissão para gerenciar o nível de acesso deste dossiê',
};

export interface DossieAtualizado {
  readonly dossie: Dossie;
  // Itens contidos cujo Nível de acesso subiu junto com o dossiê (para a auditoria).
  readonly alteracoesEmCascata: readonly AlteracaoNivelAcesso[];
}

@Injectable()
export class DossiesService {
  constructor(
    @Inject(DOSSIE_REPOSITORY)
    private readonly dossieRepository: IDossieRepository,
    @InjectRepository(Department)
    private readonly departmentRepository: Repository<Department>,
    @Inject(ARQUIVO_REPOSITORY)
    private readonly arquivoRepository: IArquivoRepository,
    private readonly classesService: ClassesService,
    private readonly nivelAcessoCascata: NivelAcessoCascataService,
    private readonly modoUsoService: ModoUsoService,
    private readonly contaAtual: ContaAtualService,
  ) {}

  private async findArquivo(arquivoId: string): Promise<Arquivo> {
    const arquivo = await this.arquivoRepository.findById(arquivoId);
    if (!arquivo) {
      throw new BadRequestException('Arquivo não encontrado');
    }
    return arquivo;
  }

  private async assertArquivoValido(arquivoId: string, departamentoId: string, acesso: Acesso): Promise<Arquivo> {
    const arquivo = await this.findArquivo(arquivoId);
    if (arquivo.departamentoId !== departamentoId) {
      const departamentosAdicionais = await this.arquivoRepository.findAdicionais(arquivo.id);
      if (!podeNoArquivo(acesso, 'VISUALIZAR', { departamentoId: arquivo.departamentoId, departamentosAdicionais })) {
        throw new BadRequestException('Arquivo não encontrado');
      }
      throw new BadRequestException('O arquivo deve pertencer ao mesmo departamento do dossiê');
    }
    if (arquivo.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new BadRequestException('Não é possível vincular dossiês a um arquivo encerrado');
    }
    return arquivo;
  }

  async findAll(filter: DossieQueryFilter, user: JwtPayload): Promise<PaginatedDossies> {
    return this.dossieRepository.findAll({ ...filter, acesso: await this.contaAtual.acesso(user) });
  }

  // O que um Arquivo guarda, para quem o vê: não é lista de trabalho, e não pede o departamento.
  async findDoArquivo(
    arquivoId: string,
    filter: Pick<DossieQueryFilter, 'search' | 'page' | 'limit'>,
    user: JwtPayload,
  ): Promise<PaginatedDossies> {
    const acesso = await this.contaAtual.acesso(user);
    const arquivo = await this.arquivoRepository.findById(arquivoId);
    const departamentosAdicionais = arquivo ? await this.arquivoRepository.findAdicionais(arquivo.id) : [];
    const ve =
      !!arquivo &&
      podeNoArquivo(acesso, 'VISUALIZAR', { departamentoId: arquivo.departamentoId, departamentosAdicionais });
    if (!ve) throw new NotFoundException('Arquivo não encontrado');
    return this.dossieRepository.findAll({ ...filter, arquivoId, acesso });
  }

  // Totais gerais dos filtros da lista (ver DossiesIndicadoresDto): cada um é a contagem do
  // filtro que a lista recebe quando o usuário o escolhe, então um nunca diverge da outra.
  async indicadores(filter: DossieQueryFilter, user: JwtPayload): Promise<DossiesIndicadoresDto> {
    const acesso = await this.contaAtual.acesso(user);
    const { departamentoId, semArquivo } = filter;
    const [abertos, encerrados, comClasse] = await Promise.all([
      this.dossieRepository.count({ ...filter, acesso, status: DOSSIE_STATUS.ABERTO }),
      this.dossieRepository.count({ ...filter, acesso, status: DOSSIE_STATUS.ENCERRADO }),
      this.dossieRepository.count({ departamentoId, semArquivo, acesso, comClasse: true }),
    ]);
    return { total: abertos + encerrados, abertos, encerrados, usaClasse: comClasse > 0 };
  }

  async countDocumentsByDossie(
    dossieIds: readonly string[],
    user: JwtPayload,
  ): Promise<Map<string, number>> {
    return this.dossieRepository.countDocumentsByDossie(dossieIds, await this.contaAtual.acesso(user));
  }

  /** O que a pessoa pode fazer em cada Dossiê, para as respostas (`acoes`). */
  async acoesPara(user: JwtPayload): Promise<(dossie: Dossie) => readonly AcaoNoDossie[]> {
    const acesso = await this.contaAtual.acesso(user);
    return (dossie) => acoesNoDossie(acesso, dossie);
  }

  async estaEmInativo({ departamentoId }: Dossie, user: JwtPayload): Promise<boolean> {
    return estaInativo(await this.contaAtual.acesso(user), departamentoId);
  }

  private async carregar(id: string): Promise<Dossie> {
    const dossie = await this.dossieRepository.findById(id);
    if (!dossie) throw new NotFoundException('Dossiê não encontrado');
    return dossie;
  }

  // Quem não vê recebe 404, como se ele não existisse; quem vê, mas não pode fazer tudo isto, 403.
  private async carregarPara(
    acoesDe: (dossie: Dossie) => readonly AcaoNoDossie[],
    id: string,
    acesso: Acesso,
  ): Promise<Dossie> {
    const dossie = await this.carregar(id);
    if (!podeNoDossie(acesso, 'VISUALIZAR', dossie)) throw new NotFoundException('Dossiê não encontrado');
    exigir(acoesDe(dossie), dossie.departamentoId, acesso);
    return dossie;
  }

  async findOne(id: string, user: JwtPayload): Promise<Dossie> {
    return this.carregarPara(() => [], id, await this.contaAtual.acesso(user));
  }

  async create(dados: CreateDossieData, user: JwtPayload): Promise<Dossie> {
    const data = { ...dados, departamentoId: dados.departamentoId.toLowerCase() };
    const acesso = await this.contaAtual.acesso(user);
    exigir(
      ['GERENCIAR_DOSSIES', ...nivelEscolhido(data.nivelAcesso, NIVEL_ACESSO.RESTRITO)],
      data.departamentoId,
      acesso,
    );
    assertInteressadoComNome(data.interessadoNome, data.interessadoDocumento);
    // No RED a Classe é opcional (categoria); no GED a classificação é obrigatória.
    if (!data.classeId && !(await this.modoUsoService.permite([MODO_USO.RED]))) {
      throw new BadRequestException('No modo GED, o Dossiê precisa de uma Classe');
    }
    const department = await this.departmentRepository.findOne({
      where: { id: data.departamentoId },
    });
    if (!department) {
      throw new BadRequestException('Departamento não encontrado');
    }

    let nivelAcesso = data.nivelAcesso ?? NIVEL_ACESSO.RESTRITO;
    if (data.arquivoId) {
      const arquivo = await this.assertArquivoValido(data.arquivoId, data.departamentoId, acesso);
      // Sem nível informado, o dossiê herda o do arquivo quando ele é mais restrito.
      nivelAcesso = data.nivelAcesso ?? maisRestrito(NIVEL_ACESSO.RESTRITO, arquivo.nivelAcesso);
      assertNaoMenosRestritoQueOPai(nivelAcesso, arquivo.nivelAcesso, DOSSIE_NO_ARQUIVO);
    }
    if (data.classeId) {
      // A versão da Temporalidade só é fixada no Dossiê no encerramento.
      await this.classesService.resolverClassificacao(data.classeId, data.departamentoId);
    }

    return this.dossieRepository.create({ ...data, nivelAcesso });
  }

  async update(id: string, data: UpdateDossieInput, user: JwtPayload): Promise<DossieAtualizado> {
    const acesso = await this.contaAtual.acesso(user);
    // Antes de qualquer escrita: falte uma permissão, nada do pedido é aplicado.
    const current = await this.carregarPara((dossie) => acoesExigidas(data, dossie), id, acesso);
    const { nivelAcesso, classeId, ...dados } = data;
    const reclassificar = classeId !== undefined && classeId !== current.classeId;
    assertInteressadoComNome(
      data.interessadoNome !== undefined ? data.interessadoNome : current.interessadoNome,
      data.interessadoDocumento !== undefined
        ? data.interessadoDocumento
        : current.interessadoDocumento,
    );
    const nivelAlvo = nivelAcesso ?? current.nivelAcesso;
    const arquivoAlvoId = data.arquivoId !== undefined ? data.arquivoId : current.arquivoId;
    if (arquivoAlvoId !== current.arquivoId || reclassificar) {
      // Classe e Arquivo decidem a versão fixada e a data de início da contagem.
      await this.assertPodeMudarClassificacao(current);
    }
    if (arquivoAlvoId) {
      const arquivo =
        data.arquivoId && data.arquivoId !== current.arquivoId
          ? await this.assertArquivoValido(data.arquivoId, current.departamentoId, acesso)
          : await this.findArquivo(arquivoAlvoId);
      assertNaoMenosRestritoQueOPai(nivelAlvo, arquivo.nivelAcesso, DOSSIE_NO_ARQUIVO);
    }

    if (reclassificar) {
      await this.assertSemDocumentoForaDaCorrente(current.id);
    }
    const classificacao = reclassificar
      ? await this.classesService.resolverClassificacao(classeId, current.departamentoId)
      : null;

    let dossie = current;
    if (classificacao) {
      await this.dossieRepository.reclassificar(
        current.id,
        classificacao.classeId,
        classificacao.temporalidadeId,
      );
    }
    if (Object.values(dados).some((value) => value !== undefined)) {
      dossie = await this.dossieRepository.update(current.id, dados);
    } else if (classificacao) {
      dossie = await this.carregar(current.id);
    }

    if (nivelAlvo === current.nivelAcesso) {
      return { dossie, alteracoesEmCascata: [] };
    }
    const alteracoesEmCascata = await this.nivelAcessoCascata.aplicarAoDossie(current.id, nivelAlvo);
    return { dossie: await this.carregar(current.id), alteracoesEmCascata };
  }

  // Encerrar inicia a contagem por ENCERRAMENTO_DOSSIE e fixa a versão vigente da
  // Temporalidade da Classe no Dossiê e nos seus documentos da Fase Corrente.
  async encerrar(id: string, user: JwtPayload): Promise<Dossie> {
    const current = await this.carregarPara(() => ['GERENCIAR_DOSSIES'], id, await this.contaAtual.acesso(user));
    if (current.status === DOSSIE_STATUS.ENCERRADO) {
      throw new ConflictException('Dossiê já está encerrado');
    }
    await this.assertArquivoAberto(current);
    const temporalidadeId = current.classeId
      ? await this.classesService.temporalidadeVigente(current.classeId)
      : null;
    return this.dossieRepository.encerrar(current.id, { dataEncerramento: hojeComoData(), temporalidadeId });
  }

  // Reabrir cancela a contagem; só vale enquanto todos os documentos estão na Corrente.
  async reabrir(id: string, user: JwtPayload): Promise<Dossie> {
    const current = await this.carregarPara(() => ['GERENCIAR_DOSSIES'], id, await this.contaAtual.acesso(user));
    if (current.status === DOSSIE_STATUS.ABERTO) {
      throw new ConflictException('Dossiê já está aberto');
    }
    await this.assertArquivoAberto(current);
    if (await this.dossieRepository.temDocumentoForaDaFaseCorrente(current.id)) {
      // Não diz quais nem por quê: podem ser Documentos que a pessoa não vê.
      throw new ConflictException('Este Dossiê guarda itens que não deixam reabri-lo');
    }
    return this.dossieRepository.reabrir(current.id);
  }

  // Num Arquivo encerrado, o encerramento do Arquivo vale para o Dossiê: encerrar ou
  // reabrir só o Dossiê exige reabrir o Arquivo antes.
  private async assertArquivoAberto(dossie: Dossie): Promise<void> {
    if (!dossie.arquivoId) return;
    const arquivo = await this.findArquivo(dossie.arquivoId);
    if (arquivo.status === ARQUIVO_STATUS.ENCERRADO) {
      throw new ConflictException('Dossiê em Arquivo encerrado: reabra o Arquivo antes');
    }
  }

  private async assertPodeMudarClassificacao(dossie: Dossie): Promise<void> {
    if (dossie.status === DOSSIE_STATUS.ENCERRADO) {
      throw new ConflictException('Dossiê encerrado: reabra o Dossiê para mudar Classe ou Arquivo');
    }
    await this.assertArquivoAberto(dossie);
  }

  // Reclassificar refixaria a Temporalidade de documentos já transferidos ou recolhidos.
  private async assertSemDocumentoForaDaCorrente(id: string): Promise<void> {
    if (await this.dossieRepository.temDocumentoForaDaFaseCorrente(id)) {
      throw new ConflictException(
        // Sem dizer quais nem por quê, como ao reabrir.
        'Este Dossiê guarda itens que não deixam mudar a Classe',
      );
    }
  }

  // Validação de um Dossiê da fila antes da classificação em lote: as mesmas regras de
  // trocar a Classe no update (permissão, aberto, Arquivo aberto, documentos na Corrente).
  async assertPodeReceberClasse(dossie: Dossie, user: JwtPayload): Promise<void> {
    exigir(['CLASSIFICAR'], dossie.departamentoId, await this.contaAtual.acesso(user));
    await this.assertPodeMudarClassificacao(dossie);
    await this.assertSemDocumentoForaDaCorrente(dossie.id);
  }

  // O que `assertPodeReceberClasse` recusaria em cada Dossiê, para a fila dizer antes. Sem
  // entrada no mapa = pode receber Classe.
  async impedimentosDeClassificacao(
    dossies: readonly Dossie[],
    user: JwtPayload,
  ): Promise<ReadonlyMap<string, ImpedimentoClassificacao>> {
    const acesso = await this.contaAtual.acesso(user);
    const arquivoIds = dossies.flatMap(({ arquivoId }) => (arquivoId === null ? [] : [arquivoId]));
    const arquivosEncerrados = new Set(await this.arquivoRepository.findIdsEncerrados(arquivoIds));

    const impedimentos = await Promise.all(
      dossies.map(async (dossie): Promise<ImpedimentoClassificacao | null> => {
        if (!podeNoDossie(acesso, 'CLASSIFICAR', dossie)) {
          return IMPEDIMENTO_CLASSIFICACAO.SEM_PERMISSAO;
        }
        if (dossie.status === DOSSIE_STATUS.ENCERRADO) {
          return IMPEDIMENTO_CLASSIFICACAO.DOSSIE_ENCERRADO;
        }
        if (dossie.arquivoId !== null && arquivosEncerrados.has(dossie.arquivoId)) {
          return IMPEDIMENTO_CLASSIFICACAO.ARQUIVO_ENCERRADO;
        }
        return (await this.dossieRepository.temDocumentoForaDaFaseCorrente(dossie.id))
          ? IMPEDIMENTO_CLASSIFICACAO.ITENS_DO_DOSSIE
          : null;
      }),
    );
    return new Map(
      dossies.flatMap(({ id }, indice) => {
        const impedimento = impedimentos[indice];
        return impedimento ? [[id, impedimento] as const] : [];
      }),
    );
  }

  // Os documentos saem do Dossiê (FK SET NULL) e voltam à fila Classificar documentos, sem a
  // Temporalidade que vinha dele. Não sai com um que já foi transferido ou recolhido, nem com um que a
  // pessoa não vê, e a recusa não diz qual dos dois é.
  async remove(id: string, user: JwtPayload): Promise<void> {
    const acesso = await this.contaAtual.acesso(user);
    const dossie = await this.carregarPara(() => ['GERENCIAR_DOSSIES'], id, acesso);
    const [foraDaCorrente, oculto] = await Promise.all([
      this.dossieRepository.temDocumentoForaDaFaseCorrente(dossie.id),
      this.dossieRepository.temDocumentoOculto(dossie.id, acesso),
    ]);
    if (foraDaCorrente || oculto) {
      throw new ConflictException('Este Dossiê guarda itens que você não pode excluir');
    }
    return this.dossieRepository.delete(dossie.id, dossie.classeId === null ? null : hojeComoData());
  }
}

function exigir(acoes: readonly AcaoNoDossie[], departamentoId: string, acesso: Acesso): void {
  const falta = acoes.find((acao) => !podeNoDossie(acesso, acao, { departamentoId }));
  if (falta === undefined) return;
  throw new ForbiddenException(estaInativo(acesso, departamentoId) ? RECUSA_SO_LEITURA : RECUSA[falta]);
}

function nivelEscolhido(nivel: NivelAcesso | null | undefined, atual: NivelAcesso): readonly AcaoNoDossie[] {
  return (nivel ?? atual) === atual ? [] : ['GERENCIAR_NIVEL_ACESSO'];
}

// Cada parte do pedido, a sua permissão. A Classe e o nível enviados como já estão não exigem nada.
function acoesExigidas(
  { nivelAcesso, classeId, ...dados }: UpdateDossieInput,
  atual: Dossie,
): readonly AcaoNoDossie[] {
  const edita = Object.values(dados).some((valor) => valor !== undefined);
  const exigidas: readonly AcaoNoDossie[] = [
    ...(edita ? (['GERENCIAR_DOSSIES'] as const) : []),
    ...(classeId !== undefined && classeId !== atual.classeId ? (['CLASSIFICAR'] as const) : []),
    ...nivelEscolhido(nivelAcesso, atual.nivelAcesso),
  ];
  return exigidas.length > 0 ? exigidas : ['GERENCIAR_DOSSIES'];
}
