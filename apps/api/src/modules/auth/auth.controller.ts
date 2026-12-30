import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  UseGuards,
  Req,
} from '@nestjs/common';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { JwtPayload, MeResponseDto } from '@ged/types';
import { ContaAtualService } from '../acesso/conta-atual.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { ModoUsoService } from '../modo-uso/modo-uso.service';

@ApiTags('auth')
@UseGuards(JwtAuthGuard)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly contaAtual: ContaAtualService,
    private readonly auditLogsService: AuditLogsService,
    private readonly modoUsoService: ModoUsoService,
  ) {}

  @Public()
  // Por IP, que uma empresa inteira pode compartilhar. O de cada pessoa: limite-de-login.ts
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Autenticar usuário e obter tokens JWT' })
  @ApiResponse({ status: 200, description: 'Login realizado com sucesso' })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas' })
  async login(@Req() req: HttpRequest, @Body() dto: LoginDto) {
    const user = await this.authService.validateUser(dto.email, dto.password);
    if (!user) {
      throw new UnauthorizedException('Credenciais inválidas');
    }
    const result = await this.authService.login(user, dto.rememberMe ?? false);
    void this.auditLogsService.log({
      usuarioId: user.id,
      acao: 'LOGIN',
      entidade: 'User',
      entidadeId: user.id,
      ipCliente: req.ip ?? null,
      userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
    });
    return result;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Renovar par de tokens via refresh token' })
  @ApiResponse({ status: 200, description: 'Tokens renovados com sucesso' })
  @ApiResponse({ status: 401, description: 'Refresh token inválido ou expirado' })
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  // Quem sai depois de uma pausa já não tem o token de acesso em dia: a prova é o refresh token.
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Encerrar a sessão e todos os tokens dela' })
  @ApiResponse({ status: 204, description: 'Logout realizado com sucesso' })
  @ApiResponse({ status: 401, description: 'Refresh token inválido ou expirado' })
  async logout(@Req() req: HttpRequest, @Body() dto: RefreshTokenDto): Promise<void> {
    const usuarioId = await this.authService.logout(dto.refreshToken);
    if (!usuarioId) return;
    void this.auditLogsService.log({
      usuarioId,
      acao: 'LOGOUT',
      entidade: 'User',
      entidadeId: usuarioId,
      ipCliente: req.ip ?? null,
      userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
    });
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retornar dados do usuário autenticado' })
  @ApiResponse({ status: 200, description: 'Dados do usuário autenticado' })
  async me(@CurrentUser() user: JwtPayload): Promise<MeResponseDto> {
    const { sub, email, role } = user;
    const perfil = await this.contaAtual.perfil(sub);
    const { modoUso } = await this.modoUsoService.obterModoAtual();
    return { sub, email, role, ...perfil, modoUso };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Solicitar redefinição de senha por e-mail' })
  @ApiResponse({
    status: 200,
    description:
      'Se o e-mail estiver cadastrado, um link de redefinição será enviado',
  })
  forgotPassword(@Body() dto: ForgotPasswordDto): { message: string } {
    this.authService.forgotPassword(dto.email);
    return {
      message:
        'Se o e-mail informado estiver cadastrado, você receberá as instruções em breve.',
    };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Redefinir senha usando o token recebido por e-mail' })
  @ApiResponse({ status: 200, description: 'Senha redefinida com sucesso' })
  @ApiResponse({ status: 400, description: 'Token inválido ou expirado' })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<{ message: string }> {
    await this.authService.resetPassword(dto.token, dto.newPassword);
    return { message: 'Senha redefinida com sucesso.' };
  }
}
