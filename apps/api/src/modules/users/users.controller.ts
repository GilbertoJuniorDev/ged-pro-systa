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
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { ROLE, type User } from '@ged/database';
import type { AuditAction, JwtPayload } from '@ged/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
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

// Os perfis têm registro próprio (`registrarPerfis`).
function dadosAuditados({ id, name, email, isActive }: User): Record<string, unknown> {
  return { id, name, email, isActive };
}

function acaoDaMudanca({ anterior, novo }: MudancaDePerfil): AuditAction {
  if (anterior === null) return 'CONCEDER_PERFIL';
  return novo === null ? 'RETIRAR_PERFIL' : 'TROCAR_PERFIL';
}

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly createUserWithProfileUseCase: CreateUserWithProfileUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
    private readonly userDepartmentsService: UserDepartmentsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @Roles(ROLE.ADMIN)
  async findAll(@CurrentUser() currentUser: JwtPayload): Promise<UserResponseDto[]> {
    const users = await this.usersService.findAll(currentUser.role);
    const departmentsByUser = await this.userDepartmentsService.findByUserIds(
      users.map((user) => user.id),
    );
    return users.map((user) => new UserResponseDto(user, departmentsByUser.get(user.id) ?? []));
  }

  @Post()
  @Roles(ROLE.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() req: HttpRequest,
    @Body() dto: CreateUserDto,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    const { id, mudancas } = await this.createUserWithProfileUseCase.execute(currentUser.sub, dto);
    const user = await this.buscar(id);
    this.registrar(req, currentUser, id, {
      acao: 'CRIAR_USUARIO',
      dadosAnteriores: null,
      dadosNovos: dadosAuditados(user),
    });
    this.registrarPerfis(req, currentUser, id, mudancas);
    return this.responder(user);
  }

  @Get(':id')
  @Roles(ROLE.ADMIN)
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<UserResponseDto> {
    return this.responder(await this.buscar(id));
  }

  @Patch(':id')
  @Roles(ROLE.ADMIN)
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
  @Roles(ROLE.ADMIN)
  async setActive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleUserStatusDto,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponseDto> {
    return this.responder(await this.usersService.setActive(id, dto.isActive, currentUser.sub));
  }

  @Delete(':id')
  @Roles(ROLE.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<void> {
    const userBefore = await this.usersService.findById(id);
    await this.usersService.remove(id, currentUser.sub);
    this.registrar(req, currentUser, id, {
      acao: 'DELETAR_USUARIO',
      dadosAnteriores: userBefore && dadosAuditados(userBefore),
      dadosNovos: null,
    });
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
