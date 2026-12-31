import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { User } from '@ged/database';
import { SITUACAO_DO_CONVITE, type SituacaoDoConvite, type SituacaoDoConviteDto } from '@ged/types';
import { CUSTO_DO_BCRYPT } from '../../common/seguranca/custo-do-bcrypt';
import { resumoDoSegredo } from '../../common/seguranca/resumo-do-segredo';
import { enderecoDaWeb } from '../../config/endereco-da-web';
import { codigoDaFalha } from '../mail/codigo-da-falha';
import { MailService } from '../mail/mail.service';
import { situacaoDoConvite } from './codigo-do-convite';

const RECUSAS = {
  [SITUACAO_DO_CONVITE.VENCIDO]: 'Este Convite venceu. Peça outro a quem cuida dos usuários na sua empresa.',
  [SITUACAO_DO_CONVITE.USADO]: 'Este Convite já foi usado. Entre com a senha que você criou.',
  [SITUACAO_DO_CONVITE.INVALIDO]: 'Este Convite não vale. Peça outro a quem cuida dos usuários na sua empresa.',
} as const;

@Injectable()
export class ConvitesService {
  private readonly logger = new Logger(ConvitesService.name);

  constructor(
    @InjectRepository(User) private readonly contas: Repository<User>,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Envia o link, depois de o Convite já estar gravado. Um e-mail que falha não é erro: diz se o servidor
   * aceitou a mensagem. O código vai depois do `#`, que o navegador não manda a servidor nenhum.
   */
  async enviar({ id, email, name }: Pick<User, 'id' | 'email' | 'name'>, codigo: string): Promise<boolean> {
    try {
      await this.mail.sendConvite(email, `${enderecoDaWeb(this.config)}/convite#codigo=${codigo}`, name);
    } catch (error) {
      this.logger.error(`O Convite de ${id} não foi enviado: ${codigoDaFalha(error)}`);
      return false;
    }
    // Só o do link enviado: outro reenvio pode ter trocado o código enquanto este saía.
    await this.contas.update({ id, conviteCodigoHash: resumoDoSegredo(codigo) }, { conviteEnviadoEm: new Date() });
    return true;
  }

  async situacao(codigo: string): Promise<SituacaoDoConvite> {
    return situacaoDoConvite(await this.contas.findOne({ where: { conviteCodigoHash: resumoDoSegredo(codigo) } }));
  }

  /** Cria a senha e abre a conta. Devolve de quem é. */
  async aceitar(codigo: string, senha: string): Promise<string> {
    const conviteCodigoHash = resumoDoSegredo(codigo);
    const conta = await this.contas.findOne({ where: { conviteCodigoHash } });
    const situacao = situacaoDoConvite(conta);
    if (!conta || situacao !== SITUACAO_DO_CONVITE.VALIDO) throw this.recusa(situacao);

    const passwordHash = await bcrypt.hash(senha, CUSTO_DO_BCRYPT);
    // Uma instrução só: entre pedidos simultâneos, um acha o Convite ainda pendente. O mesmo vale
    // para um reenvio ou uma desativação que cheguem enquanto a senha é preparada.
    const { affected } = await this.contas.update(
      { id: conta.id, conviteCodigoHash, convitePendente: true, isActive: true },
      { passwordHash, convitePendente: false },
    );
    if (affected !== 1) throw this.recusa(await this.situacao(codigo));
    return conta.id;
  }

  private recusa(situacao: SituacaoDoConvite): BadRequestException {
    const motivo = situacao === SITUACAO_DO_CONVITE.VALIDO ? SITUACAO_DO_CONVITE.INVALIDO : situacao;
    return new BadRequestException({
      message: RECUSAS[motivo],
      details: { situacao: motivo } satisfies SituacaoDoConviteDto,
    });
  }
}
