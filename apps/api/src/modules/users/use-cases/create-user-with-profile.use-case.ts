import { ConflictException, Injectable } from '@nestjs/common';
import { PhysicalPerson, User } from '@ged/database';
import type { PerfisDoUsuarioInput } from '@ged/types';
import { comDuplicidadeTraduzida } from '../../../common/database/duplicidade';
import { novoConvite } from '../../convites/codigo-do-convite';
import { DarPerfisService, type MudancaDePerfil } from '../../perfis/concessao/dar-perfis.service';
import { MudancaDeContasService } from '../../perfis/concessao/mudanca-de-contas.service';
import type { CreatePhysicalPersonDto } from '../../physical-person/dto/create-physical-person.dto';
import { mesmoEmail } from '../mesmo-email';

const REPETIDO = { email: 'E-mail já cadastrado', cpf: 'CPF já cadastrado' } as const;

export interface CreateUserWithProfileData extends PerfisDoUsuarioInput {
  readonly name: string;
  readonly email: string;
  readonly pessoaFisica: CreatePhysicalPersonDto;
}

export interface UsuarioCriado {
  readonly id: string;
  readonly mudancas: readonly MudancaDePerfil[];
  /** Só para o e-mail do Convite: não vai para resposta, log nem Auditoria. */
  readonly codigoDoConvite: string;
}

@Injectable()
export class CreateUserWithProfileUseCase {
  constructor(
    private readonly mudancaDeContas: MudancaDeContasService,
    private readonly darPerfis: DarPerfisService,
  ) {}

  async execute(autorId: string, data: CreateUserWithProfileData): Promise<UsuarioCriado> {
    const { name, pessoaFisica, ...perfis } = data;
    const email = data.email.toLowerCase();
    const convite = novoConvite();
    const cpf = pessoaFisica.cpf ?? null;

    return comDuplicidadeTraduzida(REPETIDO, () =>
      this.mudancaDeContas.executar(autorId, async (manager, autor) => {
        if (await manager.existsBy(User, { email: mesmoEmail(email) })) throw new ConflictException(REPETIDO.email);
        if (cpf !== null && (await manager.existsBy(PhysicalPerson, { cpf }))) {
          throw new ConflictException(REPETIDO.cpf);
        }

        const user = await manager.save(User, manager.create(User, { name, email, passwordHash: null, perfilEmpresaId: null, ...convite.campos }));
        await manager.save(PhysicalPerson, {
          userId: user.id,
          nome: pessoaFisica.nome,
          sobrenome: pessoaFisica.sobrenome,
          cpf,
        });
        const mudancas = await this.darPerfis.aplicar(manager, autor, user, perfis);
        return { id: user.id, mudancas, codigoDoConvite: convite.codigo };
      }),
    );
  }
}
