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

/** O banco guarda só isto de cada sessão. O token é longo e aleatório: um resumo simples basta. */
const resumoDaSessao = (refreshToken: string): string => crypto.createHash('sha256').update(refreshToken).digest('hex');

/** Conteúdo do refresh token, como `login` o assina. */
interface RefreshTokenClaims {
  readonly sub: string;
  readonly sid: string;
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

  async validateUser(
    email: string,
    password: string,
  ): Promise<Omit<User, 'passwordHash'> | null> {
    const user = await this.usersService.findByEmail(email);
    const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? SENHA_DE_NINGUEM);
    // Sem `passwordHash`, o Convite ainda não foi aceito.
    if (!user?.passwordHash || !passwordMatches) return null;

    if (!user.isActive) return null;

    const { passwordHash: _removed, ...result } = user;
    return result as Omit<User, 'passwordHash'>;
  }

  async login(
    user: Omit<User, 'passwordHash'>,
    rememberMe = false,
  ): Promise<AuthTokensResponse> {
    const tokens = await this.abrirSessao(user, rememberMe);
    await this.usersService.registrarAcesso(user.id);
    return tokens;
  }

  /** Renovar passa por aqui e não conta como acesso: a aba esquecida aberta renova sozinha. */
  private async abrirSessao(
    user: Omit<User, 'passwordHash'>,
    rememberMe: boolean,
    sessaoId: string = crypto.randomUUID(),
    manager: EntityManager = this.refreshTokenRepo.manager,
  ): Promise<AuthTokensResponse> {
    const payload = { sub: user.id, email: user.email, role: user.role, sid: sessaoId };

    const jwtSecret = this.config.getOrThrow<string>('JWT_SECRET');
    const jwtExpiry = this.config.get<string>('JWT_EXPIRES_IN') ?? '15m';
    const jwtRefreshSecret =
      this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    const jwtRefreshExpiry = rememberMe
      ? (this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d')
      : (this.config.get<string>('JWT_REFRESH_EXPIRES_IN_SHORT') ?? '1d');

    const accessExpiresIn = parseDurationToSeconds(jwtExpiry);
    const refreshExpiresIn = parseDurationToSeconds(jwtRefreshExpiry);

    const accessToken = this.jwtService.sign(payload, {
      secret: jwtSecret,
      expiresIn: accessExpiresIn,
    });

    const refreshToken = this.jwtService.sign(
      // Dois tokens da sessão assinados no mesmo segundo são dois.
      { sub: user.id, sid: sessaoId, rememberMe, jti: crypto.randomUUID() },
      { secret: jwtRefreshSecret, expiresIn: refreshExpiresIn },
    );

    await manager.save(RefreshToken, {
      token: resumoDaSessao(refreshToken),
      sessaoId,
      userId: user.id,
      expiresAt: new Date(Date.now() + refreshExpiresIn * 1000),
    });

    return { accessToken, refreshToken, expiresIn: accessExpiresIn, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokensResponse> {
    const { sub: userId, rememberMe } = this.verifyRefreshToken(refreshToken);

    return this.refreshTokenRepo.manager.transaction(async (manager) => {
      // Desativar a conta e trocar a senha mudam a pessoa antes de encerrar as sessões dela: com a pessoa
      // travada, esperam por esta renovação e encerram também a sessão que nasce aqui.
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_read' } });
      const agora = new Date();
      const sessoes = await manager.find(RefreshToken, { where: { userId } });
      const atual = sessoes.find(({ token, expiresAt }) => token === resumoDaSessao(refreshToken) && expiresAt > agora);
      if (!user || !atual) throw new UnauthorizedException('Refresh token inválido ou expirado');
      if (!user.isActive || user.convitePendente) throw new UnauthorizedException('Usuário inativo');

      for (const { id, expiresAt } of sessoes) {
        if (expiresAt <= agora) await manager.delete(RefreshToken, { id });
      }
      const sobra = new Date(agora.getTime() + SOBRA_DA_RENOVADA_MS);
      if (atual.expiresAt > sobra) await manager.update(RefreshToken, { id: atual.id }, { expiresAt: sobra });
      return this.abrirSessao(user, rememberMe ?? false, atual.sessaoId, manager);
    });
  }

  /** Só segue com um token assinado por esta API e ainda válido; o conteúdo dele não basta. */
  private verifyRefreshToken(refreshToken: string): RefreshTokenClaims {
    let claims: Partial<RefreshTokenClaims> | undefined;
    try {
      claims = this.jwtService.verify<RefreshTokenClaims>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      // Recusado logo abaixo, como o que não diz de quem é ou de qual sessão.
    }
    if (!claims?.sub || !claims.sid) throw new UnauthorizedException('Refresh token inválido ou expirado');
    return { ...claims, sub: claims.sub, sid: claims.sid };
  }

  /**
   * Encerra a sessão do token, com tudo o que ela renovou: nenhum token dela abre mais nada. Devolve de quem
   * era, ou nulo se já não estava aberta.
   */
  async logout(refreshToken: string): Promise<string | null> {
    const { sub: userId, sid: sessaoId } = this.verifyRefreshToken(refreshToken);

    return this.refreshTokenRepo.manager.transaction(async (manager) => {
      // Espera a renovação em curso, para encerrar também o token que nasce dela.
      await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!(await manager.existsBy(RefreshToken, { userId, sessaoId }))) return null;
      await manager.delete(RefreshToken, { userId, sessaoId });
      return userId;
    });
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
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    const prt = this.passwordResetTokenRepo.create({
      tokenHash,
      userId: user.id,
      expiresAt,
    });
    await this.passwordResetTokenRepo.save(prt);

    const resetUrl = `${enderecoDaWeb(this.config)}/reset-password?token=${rawToken}`;

    await this.mailService.sendPasswordReset(user.email, resetUrl, user.name);
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const tokenHash = crypto
      .createHash('sha256')
      .update(token)
      .digest('hex');

    const prt = await this.passwordResetTokenRepo.findOne({
      where: { tokenHash },
    });

    if (!prt || prt.expiresAt < new Date()) {
      throw new BadRequestException('Token inválido ou expirado');
    }

    const user = await this.usersService.findById(prt.userId);
    if (!user) {
      throw new BadRequestException('Token inválido ou expirado');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    if (!(await this.usersService.updatePassword(user.id, passwordHash))) {
      throw new BadRequestException('Token inválido ou expirado');
    }

    // Revoga todas as sessões ativas ao trocar a senha
    await this.refreshTokenRepo.delete({ userId: user.id });

    await this.passwordResetTokenRepo.delete({ id: prt.id });
  }
}

