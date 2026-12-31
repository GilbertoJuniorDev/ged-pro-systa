import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import type { Department } from '@ged/database';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ExigePermissao } from '../acesso/exige-permissao';
import type { JwtPayload } from '@ged/types';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DepartmentsService } from './departments.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { DepartmentListItemResponseDto, DepartmentResponseDto } from './dto/department-response.dto';

function dadosAuditados(department: Department): Record<string, unknown> {
  const { id, nome, sigla, descricao, icone, cor, responsavelId, isActive } = department;
  return { id, nome, sigla, descricao, icone, cor, responsavelId, isActive };
}

/** Do Responsável sai só o nome: a conta não vai na resposta. */
function paraResposta(department: Department): DepartmentResponseDto {
  const { id, nome, sigla, descricao, icone, cor, isActive, createdAt, updatedAt, responsavel } = department;
  return new DepartmentResponseDto({
    id,
    nome,
    sigla,
    descricao,
    icone,
    cor,
    isActive,
    createdAt,
    updatedAt,
    responsavel: responsavel ? { id: responsavel.id, nome: responsavel.name, ativo: responsavel.isActive } : null,
  });
}

@ApiTags('departments')
@ApiBearerAuth()
@Controller('departments')
@UseGuards(JwtAuthGuard)
export class DepartmentsController {
  constructor(
    private readonly departmentsService: DepartmentsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  // Também alimenta a escolha de departamentos nos cadastros de pessoas e de Classes.
  @Get()
  @ExigePermissao(
    'GERENCIAR_DEPARTAMENTOS',
    'GERENCIAR_USUARIOS_PERFIS',
    'GERENCIAR_CLASSIFICACAO',
    'ACESSAR_TODOS_DEPARTAMENTOS',
  )
  @ApiOperation({ summary: 'List all departments' })
  @ApiResponse({ status: 200, description: 'Departments listed successfully' })
  async findAll(@CurrentUser() user: JwtPayload): Promise<DepartmentListItemResponseDto[]> {
    const departments = await this.departmentsService.findAll(user);
    return departments.map(
      (d) =>
        new DepartmentListItemResponseDto({
          ...paraResposta(d),
          usuariosCount: d.usuariosCount,
          documentosCount: d.documentosCount,
          siglaBloqueada: d.siglaBloqueada,
        }),
    );
  }

  // Antes de ':id' para não ser capturada como id.
  @Get('responsaveis')
  @ExigePermissao('GERENCIAR_DEPARTAMENTOS')
  @ApiOperation({ summary: 'Pessoas ativas que podem ser o Responsável de um departamento' })
  @ApiResponse({ status: 200, description: 'Por nome' })
  findResponsaveis(): Promise<{ id: string; nome: string }[]> {
    return this.departmentsService.findResponsaveis();
  }

  @Get(':id')
  @ExigePermissao('GERENCIAR_DEPARTAMENTOS')
  @ApiOperation({ summary: 'Get department by ID' })
  @ApiResponse({ status: 200, description: 'Department found' })
  @ApiResponse({ status: 404, description: 'Department not found' })
  async findOne(@Param('id') id: string): Promise<DepartmentResponseDto> {
    return paraResposta(await this.departmentsService.findOne(id));
  }

  @Post()
  @ExigePermissao('GERENCIAR_DEPARTAMENTOS')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new department' })
  @ApiResponse({ status: 201, description: 'Department created successfully' })
  @ApiResponse({ status: 409, description: 'Department name already exists' })
  async create(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateDepartmentDto,
  ): Promise<DepartmentResponseDto> {
    const department = await this.departmentsService.create(dto);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'CRIAR_DEPARTAMENTO',
      entidade: 'Department',
      entidadeId: department.id,
      dadosAnteriores: null,
      dadosNovos: dadosAuditados(department),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return paraResposta(department);
  }

  @Patch(':id')
  @ExigePermissao('GERENCIAR_DEPARTAMENTOS')
  @ApiOperation({ summary: 'Update a department' })
  @ApiResponse({ status: 200, description: 'Department updated successfully' })
  @ApiResponse({ status: 404, description: 'Department not found' })
  @ApiResponse({ status: 409, description: 'Name or sigla already in use, or sigla locked by an Arquivo' })
  async update(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentDto,
  ): Promise<DepartmentResponseDto> {
    const before = await this.departmentsService.findOne(id);
    const department = await this.departmentsService.update(id, dto);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'ATUALIZAR_DEPARTAMENTO',
      entidade: 'Department',
      entidadeId: department.id,
      dadosAnteriores: dadosAuditados(before),
      dadosNovos: dadosAuditados(department),
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return paraResposta(department);
  }

  @Delete(':id')
  @ExigePermissao('GERENCIAR_DEPARTAMENTOS')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a department' })
  @ApiResponse({ status: 204, description: 'Department deleted successfully' })
  @ApiResponse({ status: 404, description: 'Department not found' })
  @ApiResponse({ status: 409, description: 'In use: `details.usos` says by what kinds of thing' })
  async remove(
    @Req() req: HttpRequest,
    @CurrentUser() currentUser: JwtPayload,
    @Param('id') id: string,
  ): Promise<void> {
    const before = await this.departmentsService.findOne(id);
    await this.departmentsService.remove(before.id);
    void this.auditLogsService.log({
      usuarioId: currentUser.sub,
      acao: 'DELETAR_DEPARTAMENTO',
      entidade: 'Department',
      entidadeId: before.id,
      dadosAnteriores: dadosAuditados(before),
      dadosNovos: null,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
