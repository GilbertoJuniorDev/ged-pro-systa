import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PhysicalPerson, User } from '@ged/database';
import type { PerfisDoUsuarioInput } from '@ged/types';
import { comDuplicidadeTraduzida } from '../../../common/database/duplicidade';
import { DarPerfisService, type MudancaDePerfil } from '../../perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '../../perfis/concessao/mudanca-de-contas.service';
import type { CreatePhysicalPersonDto } from '../../physical-person/dto/create-physical-person.dto';

const BCRYPT_ROUNDS = 12;
const REPETIDO = { email: 'E-mail já cadastrado', cpf: 'CPF já cadastrado' } as const;

export interface CreateUserWithProfileData extends PerfisDoUsuarioInput {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly pessoaFisica: CreatePhysicalPersonDto;
}

export interface UsuarioCriado {
  readonly id: string;
  readonly mudancas: readonly MudancaDePerfil[];
}

@Injectable()
export class CreateUserWithProfileUseCase {
  constructor(
    private readonly mudancaDeContas: MudancaDeContasService,
    private readonly darPerfis: DarPerfisService,
  ) {}

  async execute(autorId: string, data: CreateUserWithProfileData): Promise<UsuarioCriado> {
    const { name, email, password, pessoaFisica, ...perfis } = data;
    // Antes da trava, que faz os outros pedidos esperarem.
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const cpf = pessoaFisica.cpf ?? null;

    return comDuplicidadeTraduzida(REPETIDO, () =>
      this.mudancaDeContas.executar(autorId, async (manager, autor) => {
        if (await manager.existsBy(User, { email })) throw new ConflictException(REPETIDO.email);
        if (cpf !== null && (await manager.existsBy(PhysicalPerson, { cpf }))) {
          throw new ConflictException(REPETIDO.cpf);
        }

        const user = await manager.save(User, manager.create(User, { name, email, passwordHash, perfilEmpresaId: null }));
        await manager.save(PhysicalPerson, {
          userId: user.id,
          nome: pessoaFisica.nome,
          sobrenome: pessoaFisica.sobrenome,
          cpf,
        });
        return { id: user.id, mudancas: await this.darPerfis.aplicar(manager, autor, user, perfis) };
      }),
    );
  }
}
