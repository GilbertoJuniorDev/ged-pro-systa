import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { TipoDocumental } from '@ged/database';
import type {
  CreateTipoDocumentalData,
  ITipoDocumentalRepository,
  UpdateTipoDocumentalData,
} from './interfaces/tipo-documental-repository.interface';

export const TIPO_DOCUMENTAL_REPOSITORY = 'TIPO_DOCUMENTAL_REPOSITORY';

const NOME_DUPLICADO = 'Já existe um Tipo documental com este nome';

@Injectable()
export class TiposDocumentaisService {
  constructor(
    @Inject(TIPO_DOCUMENTAL_REPOSITORY)
    private readonly repository: ITipoDocumentalRepository,
  ) {}

  findAll(): Promise<TipoDocumental[]> {
    return this.repository.findAll();
  }

  async findOne(id: string): Promise<TipoDocumental> {
    const tipo = await this.repository.findById(id);
    if (!tipo) throw new NotFoundException('Tipo documental não encontrado');
    return tipo;
  }

  // Tipo escolhido ao Protocolar: precisa existir e estar ativo.
  async assertSelecionavel(id: string): Promise<void> {
    const tipo = await this.repository.findById(id);
    if (!tipo || !tipo.isActive) {
      throw new BadRequestException('Tipo documental não encontrado ou inativo');
    }
  }

  async create(data: CreateTipoDocumentalData): Promise<TipoDocumental> {
    const nome = data.nome.trim();
    if (await this.repository.findByNome(nome)) throw new ConflictException(NOME_DUPLICADO);
    return this.repository.create({ ...data, nome });
  }

  async update(id: string, data: UpdateTipoDocumentalData): Promise<TipoDocumental> {
    await this.findOne(id);
    const nome = data.nome?.trim();
    if (nome !== undefined) {
      const existente = await this.repository.findByNome(nome);
      if (existente && existente.id !== id) throw new ConflictException(NOME_DUPLICADO);
    }
    return this.repository.update(id, nome === undefined ? data : { ...data, nome });
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    if (await this.repository.emUsoPorDocumentos(id)) {
      throw new ConflictException(
        'Tipo documental em uso por documentos; desative-o em vez de excluir',
      );
    }
    await this.repository.delete(id);
  }
}
