import {
  Injectable,
  Logger,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User, RefreshToken, PasswordResetToken } from '@ged/database';
import type { AuthTokensResponse } from '@ged/types';
import { UsersService } from '../users/users.service';
import { enderecoDaWeb } from '../../config/endereco-da-web';
import { codigoDaFalha } from '../mail/codigo-da-falha';
import { MailService } from '../mail/mail.service';

/** Custo (rounds) do bcrypt para hashes gerados pela aplicação */
const BCRYPT_ROUNDS = 12;
/** Resumo de uma senha que ninguém tem: o login confere sempre uma, e demora o mesmo com qualquer e-mail. */
const SENHA_DE_NINGUEM = '$2b$12$VOyvw48YnkoD1kNU7NsfPeIzLCeYdvEKVKwpy9xyYEyKgy2t2CUDW';

/** Quanto a sessão renovada ainda vale, para os pedidos que já tinham saído com ela: outra aba, a mesma página. */
const SOBRA_DA_RENOVADA_MS = 60_000;

/** O banco guarda só isto de cada sessão e de cada troca de senha. O token não se adivinha: um resumo simples basta. */
const resumoDoToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

/** O id da sessão que nasce da renovação desta: um só, seja qual for o pedido que renova. */
function idDaSeguinte({ token }: RefreshToken): string {
  const h = resumoDoToken(`seguinte de ${token}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Lê a pessoa e a segura até o fim da transação: entrar, renovar e trocar a senha correm um de cada vez. Não
 * segura quem só se refere a ela, como a Auditoria.
 */
const travarPessoa = (manager: EntityManager, id: string): Promise<User | null> =>
  manager.findOne(User, {
    where: { id },
    select: { id: true, email: true, name: true, isActive: true, convitePendente: true, passwordHash: true },
    lock: { mode: 'for_no_key_update' },
  });

interface NovaSessao {
  readonly rememberMe: boolean;
  readonly id?: string;
  readonly inicio?: Date;
}

/** Conteúdo do refresh token, como `login` o assina. */
interface RefreshTokenClaims {
  readonly sub: string;
  readonly rememberMe?: boolean;
}

/** Converte uma string de duração (ex: "15m", "7d") para segundos */
function parseDurationToSeconds(duration: string): number {
  const match = /^(\d+)(ms|s|m|h|d|w)$/.exec(duration);
  if (!match) return 900;
  const value = parseInt(match[1], 10);
  const multipliers: Record<string, number> = {
    ms: 0.001,
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
    w: 604800,
  };
  return Math.floor(value * (multipliers[match[2]] ?? 1));
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly mailService: MailService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepo: Repository<RefreshToken>,
    @InjectRepository(PasswordResetToken)
    private readonly passwordResetTokenRepo: Repository<PasswordResetToken>,
  ) {}

  /** Nulo quando o e-mail e a senha não abrem nenhuma conta. */
  async login(email: string, password: string, rememberMe = false): Promise<AuthTokensResponse | null> {
    const user = await this.usersService.findByEmail(email);
    const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? SENHA_DE_NINGUEM);
    // Sem `passwordHash`, o Convite ainda não foi aceito.
    if (!user?.passwordHash || !passwordMatches) return null;

    const tokens = await this.refreshTokenRepo.manager.transaction(async (manager) => {
      // Conferir a senha demora: nesse meio tempo ela pode ter sido trocada, ou a conta desativada.
      const atual = await travarPessoa(manager, user.id);
      if (!atual?.isActive || atual.passwordHash !== user.passwordHash) return null;
      return this.abrirSessao(manager, atual, { rememberMe });
    });
    if (tokens) await this.usersService.registrarAcesso(user.id);
    return tokens;
  }

  /** Renovar passa por aqui e não conta como acesso: a aba esquecida aberta renova sozinha. */
  private async abrirSessao(
    manager: EntityManager,
    user: User,
    { rememberMe, id = crypto.randomUUID(), inicio = new Date() }: NovaSessao,
  ): Promise<AuthTokensResponse> {
    const { refreshToken, expiresAt } = this.assinarSessao(user.id, rememberMe, id, inicio);
    await manager.save(RefreshToken, { id, token: resumoDoToken(refreshToken), userId: user.id, expiresAt });
    return this.tokensDa(user, refreshToken);
  }

  /** Os mesmos dados dão sempre o mesmo token, que assim se refaz sem ficar guardado. */
  private assinarSessao(
    userId: string,
    rememberMe: boolean,
    id: string,
    inicio: Date,
  ): { readonly refreshToken: string; readonly expiresAt: Date } {
    const duracao = rememberMe
      ? (this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d')
      : (this.config.get<string>('JWT_REFRESH_EXPIRES_IN_SHORT') ?? '1d');
    const iat = Math.floor(inicio.getTime() / 1000);
    const exp = iat + parseDurationToSeconds(duracao);
    const refreshToken = this.jwtService.sign(
      { sub: userId, rememberMe, jti: id, iat, exp },
      { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') },
    );
    return { refreshToken, expiresAt: new Date(exp * 1000) };
  }

  private tokensDa({ id, email, name }: User, refreshToken: string): AuthTokensResponse {
    const expiresIn = parseDurationToSeconds(this.config.get<string>('JWT_EXPIRES_IN') ?? '15m');
    const accessToken = this.jwtService.sign(
      { sub: id, email },
      { secret: this.config.getOrThrow<string>('JWT_SECRET'), expiresIn },
    );
    return { accessToken, refreshToken, expiresIn, user: { id, email, name } };
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokensResponse> {
    const { sub: userId, rememberMe = false } = this.verifyRefreshToken(refreshToken);

    return this.refreshTokenRepo.manager.transaction(async (manager) => {
      // Desativar a conta e trocar a senha mudam a pessoa antes de encerrar as sessões dela: com a pessoa
      // travada, esperam por esta renovação e encerram também a sessão que nasce aqui.
      const user = await travarPessoa(manager, userId);
      const agora = new Date();
      const sessoes = await manager.find(RefreshToken, { where: { userId } });
      const atual = sessoes.find(({ token, expiresAt }) => token === resumoDoToken(refreshToken) && expiresAt > agora);
      if (!user || !atual) throw new UnauthorizedException('Refresh token inválido ou expirado');
      if (!user.isActive || user.convitePendente) throw new UnauthorizedException('Usuário inativo');

      const jaRenovada = this.sessaoQueASegue(sessoes, atual, rememberMe);
      if (jaRenovada) return this.tokensDa(user, jaRenovada);

      for (const { id, expiresAt } of sessoes) {
        if (expiresAt <= agora) await manager.delete(RefreshToken, { id });
      }
      await manager.update(RefreshToken, { id: atual.id }, { expiresAt: new Date(agora.getTime() + SOBRA_DA_RENOVADA_MS) });
      return this.abrirSessao(manager, user, { rememberMe, id: idDaSeguinte(atual), inicio: agora });
    });
  }

  /**
   * Os pedidos de uma página saem juntos, com o mesmo token. O primeiro a renovar abre a sessão
   * seguinte; os outros recebem essa mesma, em vez de abrir uma cada um.
   */
  private sessaoQueASegue(
    sessoes: readonly RefreshToken[],
    renovada: RefreshToken,
    rememberMe: boolean,
  ): string | undefined {
    const seguinte = sessoes.find(({ id }) => id === idDaSeguinte(renovada));
    if (!seguinte) return undefined;
    const inicio = new Date(renovada.expiresAt.getTime() - SOBRA_DA_RENOVADA_MS);
    return (
      this.sessaoQueASegue(sessoes, seguinte, rememberMe) ??
      this.assinarSessao(seguinte.userId, rememberMe, seguinte.id, inicio).refreshToken
    );
  }

  /** Só segue com um token assinado por esta API e ainda válido; o conteúdo dele não basta. */
  private verifyRefreshToken(refreshToken: string): RefreshTokenClaims {
    try {
      return this.jwtService.verify<RefreshTokenClaims>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Refresh token inválido ou expirado');
    }
  }

  async logout(userId: string, refreshToken: string): Promise<void> {
    const sessoes = await this.refreshTokenRepo.find({ where: { userId } });
    const esta = sessoes.find(({ token }) => token === resumoDoToken(refreshToken));
    if (!esta) return;
    // Com ela sai a que ela renovou, que ainda valeria por um minuto.
    for (const sessao of sessoes) {
      if (sessao === esta || idDaSeguinte(sessao) === esta.id) await this.refreshTokenRepo.delete({ id: sessao.id });
    }
  }

  /**
   * Não espera nem conta o que aconteceu: a resposta é a mesma, no mesmo tempo, para qualquer
   * endereço. A falha fica no log.
   */
  forgotPassword(email: string): void {
    this.enviarRecuperacao(email).catch((error: unknown) => {
      this.logger.error(`A recuperação de senha não foi enviada: ${codigoDaFalha(error)}`);
    });
  }

  private async enviarRecuperacao(email: string): Promise<void> {
    const user = await this.usersService.findByEmail(email);
    // Quem tem Convite pendente cria a senha por ele.
    if (!user || user.convitePendente) return;

    // Remove any outstanding reset tokens for this user before issuing a new one
    await this.passwordResetTokenRepo.delete({ userId: user.id });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = resumoDoToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    const prt = this.passwordResetTokenRepo.create({
      tokenHash,
      userId: user.id,
      expiresAt,
    });
    await this.passwordResetTokenRepo.save(prt);

    // Depois do `#`, que o navegador não manda a servidor nenhum.
    const resetUrl = `${enderecoDaWeb(this.config)}/reset-password#token=${rawToken}`;

    await this.mailService.sendPasswordReset(user.email, resetUrl, user.name);
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const recusa = () => new BadRequestException('Token inválido ou expirado');
    const pedido = await this.passwordResetTokenRepo.findOne({ where: { tokenHash: resumoDoToken(token) } });
    if (!pedido || pedido.expiresAt < new Date()) throw recusa();

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.passwordResetTokenRepo.manager.transaction(async (manager) => {
      await travarPessoa(manager, pedido.userId);
      // Entre pedidos simultâneos, um só ainda acha o token.
      const { affected: usado } = await manager.delete(PasswordResetToken, { id: pedido.id });
      if (usado !== 1) throw recusa();
      // Quem tem Convite pendente cria a senha por ele.
      const { affected: trocada } = await manager.update(User, { id: pedido.userId, convitePendente: false }, { passwordHash });
      if (trocada !== 1) throw recusa();
      await manager.delete(RefreshToken, { userId: pedido.userId });
      await manager.delete(PasswordResetToken, { userId: pedido.userId });
    });
  }
}

