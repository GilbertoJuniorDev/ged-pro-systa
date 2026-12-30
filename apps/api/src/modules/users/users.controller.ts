import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import type { User, UserDepartment } from '@ged/database';
import type { AuditAction, JwtPayload } from '@ged/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ExigePermissao } from '../acesso/exige-permissao';
import { ConvitesService } from '../convites/convites.service';
import { UsersService } from './users.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { CreateAuditLogData } from '../audit-logs/dto/create-audit-log.dto';
import type { MudancaDePerfil } from '../perfis/concessao/dar-perfis.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ToggleUserStatusDto } from './dto/toggle-user-status.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { CreateUserWithProfileUseCase } from './use-cases/create-user-with-profile.use-case';
import { UpdateUserUseCase } from './use-cases/update-user.use-case';
import { UserDepartmentsService } from '../user-departments/user-departments.service';

// Os perfis dados, trocados e retirados têm registro próprio (`registrarPerfis`).
function dadosAuditados({ id, name, email, isActive }: User): Record<string, unknown> {
  return { id, name, email, isActive };
}

/** O que se perde com a conta: a exclusão não deixa outro lugar onde ver os perfis dela. */
function perfisAuditados(user: User, vinculos: readonly UserDepartment[]): Record<string, unknown> {
  return {
    perfilEmpresa: user.perfilEmpresa?.nome ?? null,
    perfisPorDepartamento: vinculos.map(({ departamento, perfil }) => `${departamento.nome}: ${perfil.nome}`),
  };
}

function acaoDaMudanca({ anterior, novo }: MudancaDePerfil): AuditAction {
  if (anterior === null) return 'CONCEDER_PERFIL';
  return novo === null ? 'RETIRAR_PERFIL' : 'TROCAR_PERFIL';
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
@ExigePermissao('GERENCIAR_USUARIOS_PERFIS')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly createUserWithProfileUseCase: CreateUserWithProfileUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly auditLogsService: AuditLogsService,
    private readonly convitesService: ConvitesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar os usuários, com os perfis de cada um' })
  @ApiResponse({ status: 200, description: 'Usuários' })
  @ApiResponse({ status: 403, description: 'Falta a permissão "Gerenciar usuários e perfis"' })
  async findAll(@CurrentUser() currentUser: JwtPayload): Promise<UserResponseDto[]> {
    const users = await this.usersService.findAll(currentUser);
    const departmentsByUser = await this.userDepartmentsService.findByUserIds(
      users.map((user) => user.id),
    );
    return users.map((user) => new UserResponseDto(user, departmentsByUser.get(user.id) ?? []));
  }

  @Post()
  @ApiOperation({ summary: 'Cadastrar um usuário e enviar o Convite' })
  @ApiResponse({ status: 201, description: 'Usuário criado; `convite` diz se o e-mail saiu' })
  @ApiResponse({ status: 403, description: 'Falta a quem cadastra uma das permissões dos perfis dados' })
  @ApiResponse({ status: 409, description: 'Já existe um usuário com o e-mail ou o CPF' })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() req: HttpRequest,
    @Body() dto: CreateUserDto,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    const { id, mudancas, codigoDoConvite } = await this.createUserWithProfileUseCase.execute(currentUser.sub, dto);
    const user = await this.buscar(id);
    this.registrar(req, currentUser, id, {
      acao: 'CRIAR_USUARIO',
      dadosAnteriores: null,
      dadosNovos: dadosAuditados(user),
    });
    this.registrarPerfis(req, currentUser, id, mudancas);
    return this.convidar(user, codigoDoConvite);
  }

  @Post(':id/convite')
  @ApiOperation({ summary: 'Gerar outro Convite e enviá-lo, no lugar do anterior' })
  @ApiResponse({ status: 200, description: 'Usuário; `convite` diz se o e-mail saiu' })
  @ApiResponse({ status: 403, description: 'Falta a permissão, ou uma das permissões dos perfis da pessoa' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  @ApiResponse({ status: 409, description: 'A pessoa já aceitou o Convite, ou está desativada' })
  @HttpCode(HttpStatus.OK)
  async reenviarConvite(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    const { user, codigo } = await this.usersService.renovarConvite(id, currentUser.sub);
    this.registrar(req, currentUser, user.id, { acao: 'REENVIAR_CONVITE', dadosAnteriores: null, dadosNovos: null });
    return this.convidar(user, codigo);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Buscar um usuário por ID' })
  @ApiResponse({ status: 200, description: 'Usuário encontrado' })
  @ApiResponse({ status: 403, description: 'Falta a permissão "Gerenciar usuários e perfis"' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    const user = await this.usersService.findVisivel(id, currentUser);
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return this.responder(user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Mudar o nome e os perfis de um usuário' })
  @ApiResponse({ status: 200, description: 'Usuário atualizado' })
  @ApiResponse({ status: 403, description: 'Falta a quem altera uma das permissões dos perfis que mudam' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  @ApiResponse({ status: 409, description: 'A empresa ficaria sem nenhum Administrador ativo' })
  async update(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    const userBefore = await this.buscar(id);
    const mudancas = await this.updateUserUseCase.execute(currentUser.sub, id, dto);
    const user = await this.buscar(id);
    this.registrar(req, currentUser, id, {
      acao: 'ATUALIZAR_USUARIO',
      dadosAnteriores: dadosAuditados(userBefore),
      dadosNovos: dadosAuditados(user),
    });
    this.registrarPerfis(req, currentUser, id, mudancas);
    return this.responder(user);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Ativar ou desativar um usuário' })
  @ApiResponse({ status: 200, description: 'Usuário atualizado' })
  @ApiResponse({ status: 403, description: 'Falta a permissão, ou uma das permissões dos perfis da pessoa' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  @ApiResponse({ status: 400, description: 'É a própria conta, ou a de um Super Admin' })
  @ApiResponse({ status: 409, description: 'A empresa ficaria sem nenhum Administrador ativo' })
  async setActive(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleUserStatusDto,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    const userBefore = await this.usersService.findById(id);
    const dadosAnteriores = userBefore && dadosAuditados(userBefore);
    const user = await this.usersService.setActive(id, dto.isActive, currentUser.sub);
    this.registrar(req, currentUser, user.id, {
      acao: 'ATUALIZAR_USUARIO',
      dadosAnteriores,
      dadosNovos: dadosAuditados(user),
    });
    return this.responder(user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Excluir um usuário' })
  @ApiResponse({ status: 204, description: 'Usuário excluído' })
  @ApiResponse({ status: 403, description: 'Falta a permissão, ou uma das permissões dos perfis da pessoa' })
  @ApiResponse({ status: 404, description: 'Usuário não encontrado' })
  @ApiResponse({ status: 400, description: 'É a própria conta, a de um Super Admin ou uma com ações na Auditoria' })
  @ApiResponse({ status: 409, description: 'A empresa ficaria sem nenhum Administrador ativo' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<void> {
    const userBefore = await this.usersService.findById(id);
    const perfisAntes = await this.userDepartmentsService.findByUserId(id);
    await this.usersService.remove(id, currentUser.sub);
    this.registrar(req, currentUser, id, {
      acao: 'DELETAR_USUARIO',
      dadosAnteriores: userBefore && { ...dadosAuditados(userBefore), ...perfisAuditados(userBefore, perfisAntes) },
      dadosNovos: null,
    });
  }

  /** A conta já está gravada: se o e-mail falha, a resposta diz em `convite.enviado`. */
  private async convidar(user: User, codigo: string): Promise<UserResponseDto> {
    await this.convitesService.enviar(user, codigo);
    return this.responder(await this.buscar(user.id));
  }

  private async buscar(id: string): Promise<User> {
    const user = await this.usersService.findById(id);
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return user;
  }

  private async responder(user: User): Promise<UserResponseDto> {
    return new UserResponseDto(user, await this.userDepartmentsService.findByUserId(user.id));
  }

  private registrar(
    req: HttpRequest,
    autor: JwtPayload,
    usuarioId: string,
    registro: Pick<CreateAuditLogData, 'acao' | 'dadosAnteriores' | 'dadosNovos'>,
  ): void {
    void this.auditLogsService.log({
      ...registro,
      usuarioId: autor.sub,
      entidade: 'User',
      entidadeId: usuarioId,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  /** Um registro por perfil dado, trocado ou retirado. */
  private registrarPerfis(
    req: HttpRequest,
    autor: JwtPayload,
    usuarioId: string,
    mudancas: readonly MudancaDePerfil[],
  ): void {
    for (const mudanca of mudancas) {
      const { departamento, anterior, novo } = mudanca;
      const dados = (perfil: MudancaDePerfil['novo']) =>
        perfil && {
          perfilId: perfil.id,
          perfil: perfil.nome,
          ...(departamento && { departamentoId: departamento.id, departamento: departamento.nome }),
        };
      this.registrar(req, autor, usuarioId, {
        acao: acaoDaMudanca(mudanca),
        dadosAnteriores: dados(anterior),
        dadosNovos: dados(novo),
      });
    }
  }
}
