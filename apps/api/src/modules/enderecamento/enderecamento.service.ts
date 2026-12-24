import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { NivelEnderecamento } from '@ged/database';
import type {
  EnderecamentoRecord,
  IEnderecamentoRepository,
} from './interfaces/enderecamento-repository.interface';
import {
  limparNomeEnderecamento,
  normalizarNomeEnderecamento,
  podeFicarSob,
} from './enderecamento';

export const ENDERECAMENTO_REPOSITORY = 'ENDERECAMENTO_REPOSITORY';

export interface CreateEnderecamentoInput {
  readonly nivel: NivelEnderecamento;
  readonly nome: string;
  readonly paiId?: string | null;
}

export interface UpdateEnderecamentoInput {
  readonly nome?: string;
  readonly paiId?: string | null;
}

function codigoPg(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

@Injectable()
export class EnderecamentoService {
  constructor(
    @Inject(ENDERECAMENTO_REPOSITORY)
    private readonly repository: IEnderecamentoRepository,
  ) {}

  findAll(): Promise<EnderecamentoRecord[]> {
    return this.repository.findAll();
  }

  async findOne(id: string): Promise<EnderecamentoRecord> {
    const no = await this.repository.findById(id);
    if (!no) throw new NotFoundException('Local do Endereçamento não encontrado');
    return no;
  }

  // Para quem aponta um Arquivo para um local: o local precisa existir.
  async assertExiste(id: string): Promise<void> {
    if (!(await this.repository.findById(id))) {
      throw new BadRequestException('Local do Endereçamento não encontrado');
    }
  }

  // O local e todos os sublocais (para consultar o que está guardado ali).
  async idsDaSubarvore(id: string): Promise<string[]> {
    await this.findOne(id);
    return this.repository.idsDaSubarvore(id);
  }

  async create(input: CreateEnderecamentoInput): Promise<EnderecamentoRecord> {
    const paiId = input.paiId ?? null;
    await this.assertPaiValido(input.nivel, paiId);
    const nome = limparNomeEnderecamento(input.nome);
    const nomeNormalizado = normalizarNomeEnderecamento(nome);
    await this.assertSemIrmaoHomonimo(paiId, input.nivel, nomeNormalizado);
    return this.comConflitoTraduzido(() =>
      this.repository.create({ nivel: input.nivel, nome, nomeNormalizado, paiId }),
    );
  }

  async update(id: string, input: UpdateEnderecamentoInput): Promise<EnderecamentoRecord> {
    const atual = await this.findOne(id);
    const paiId = input.paiId !== undefined ? input.paiId : atual.paiId;
    if (input.paiId !== undefined && input.paiId !== atual.paiId) {
      // Como só se desce de nível, o novo pai nunca é o próprio nó nem um sublocal dele.
      await this.assertPaiValido(atual.nivel, paiId);
    }
    const nome = input.nome !== undefined ? limparNomeEnderecamento(input.nome) : atual.nome;
    const nomeNormalizado = normalizarNomeEnderecamento(nome);
    await this.assertSemIrmaoHomonimo(paiId, atual.nivel, nomeNormalizado, id);
    return this.comConflitoTraduzido(() =>
      this.repository.update(id, { nome, nomeNormalizado, paiId }),
    );
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    if ((await this.repository.countFilhos(id)) > 0) {
      throw new ConflictException('Não é possível remover: o local tem sublocais');
    }
    if ((await this.repository.countArquivos(id)) > 0) {
      throw new ConflictException('Não é possível remover: há Arquivos guardados neste local');
    }
    try {
      await this.repository.delete(id);
    } catch (error) {
      if (codigoPg(error) === '23503') {
        throw new ConflictException('Não é possível remover: o local está em uso');
      }
      throw error;
    }
  }

  private async assertPaiValido(nivel: NivelEnderecamento, paiId: string | null): Promise<void> {
    if (paiId === null) return;
    const pai = await this.repository.findById(paiId);
    if (!pai) {
      throw new BadRequestException('Local pai não encontrado');
    }
    if (!podeFicarSob(nivel, pai.nivel)) {
      throw new BadRequestException('O local pai precisa ser de um nível mais externo');
    }
  }

  // `excetoId`: o próprio local, ao renomear ou mover, não conta como homônimo.
  private async assertSemIrmaoHomonimo(
    paiId: string | null,
    nivel: NivelEnderecamento,
    nomeNormalizado: string,
    excetoId?: string,
  ): Promise<void> {
    const homonimo = await this.repository.findIrmao(paiId, nivel, nomeNormalizado);
    if (homonimo && homonimo.id !== excetoId) {
      throw new ConflictException('Já existe um local com esse nome neste nível');
    }
  }

  // Corrida entre duas criações do mesmo nome: o índice único decide.
  private async comConflitoTraduzido<T>(operacao: () => Promise<T>): Promise<T> {
    try {
      return await operacao();
    } catch (error) {
      if (codigoPg(error) === '23505') {
        throw new ConflictException('Já existe um local com esse nome neste nível');
      }
      throw error;
    }
  }
}
