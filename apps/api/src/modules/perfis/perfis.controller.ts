import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Perfil } from '@ged/database';
import type { AuditAction, ConcessaoDto, EdicaoDePerfisDto, JwtPayload } from '@ged/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { HttpRequest } from '../../common/interfaces/http-request.interface';
import { ExigePermissao } from '../acesso/exige-permissao';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AlterarPerfilDto, CriarPerfilDto } from './dto/editar-perfil.dto';
import { PerfilResponseDto } from './dto/perfil-response.dto';
import { PerfisService } from './perfis.service';

function dadosAuditados({ nome, escopo, descricao, permissoes }: Perfil): Record<string, unknown> {
  return { nome, escopo, descricao, permissoes };
}

@ApiTags('perfis')
@ApiBearerAuth()
@Controller('perfis')
@ExigePermissao('GERENCIAR_USUARIOS_PERFIS')
@UseGuards(JwtAuthGuard)
export class PerfisController {
  constructor(
    private readonly perfisService: PerfisService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar os perfis, o que cada um permite e quantas pessoas o têm' })
  @ApiResponse({ status: 200, description: 'Perfis da empresa e do departamento' })
  async findAll(): Promise<PerfilResponseDto[]> {
    const [perfis, pessoas] = await Promise.all([this.perfisService.findAll(), this.perfisService.pessoas()]);
    return perfis.map((perfil) => new PerfilResponseDto(perfil, pessoas.get(perfil.id) ?? 0));
  }

  @Get('concessao')
  @ApiOperation({ summary: 'O que falta à pessoa conectada para dar ou retirar cada perfil' })
  @ApiResponse({ status: 200, description: 'Permissões que faltam, por perfil e departamento' })
  concessao(@CurrentUser() user: JwtPayload): Promise<ConcessaoDto> {
    return this.perfisService.concessao(user.sub);
  }

  @Get('edicao')
  @ApiOperation({ summary: 'Quais perfis a pessoa conectada pode alterar e o que pode marcar neles' })
  @ApiResponse({ status: 200, description: 'Impedimento de cada perfil e permissões que faltam' })
  edicao(@CurrentUser() user: JwtPayload): Promise<EdicaoDePerfisDto> {
    return this.perfisService.edicao(user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Criar um perfil da empresa ou do departamento' })
  @ApiResponse({ status: 201, description: 'Perfil criado' })
  @ApiResponse({ status: 403, description: 'Falta a quem cria uma das permissões do perfil' })
  @ApiResponse({ status: 409, description: 'Já existe um perfil do mesmo escopo com o nome' })
  async create(
    @Req() req: HttpRequest,
    @Body() dto: CriarPerfilDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PerfilResponseDto> {
    const perfil = await this.perfisService.criar(user.sub, dto);
    this.registrar(req, user, 'CRIAR_PERFIL', perfil.id, null, perfil);
    return new PerfilResponseDto(perfil, 0);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Renomear, descrever e mudar o que um perfil permite' })
  @ApiResponse({ status: 200, description: 'Perfil alterado. No RED, as permissões ocultas ficam como estavam' })
  @ApiResponse({ status: 403, description: 'Perfil da própria pessoa, do Administrador ou com permissão que ela não tem' })
  @ApiResponse({ status: 409, description: 'Nome em uso, ou a empresa ficaria sem Administrador ativo' })
  async update(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AlterarPerfilDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<PerfilResponseDto> {
    const { antes, depois } = await this.perfisService.alterar(user.sub, id, dto);
    if (JSON.stringify(dadosAuditados(antes)) !== JSON.stringify(dadosAuditados(depois))) {
      this.registrar(req, user, 'ATUALIZAR_PERFIL', depois.id, antes, depois);
    }
    return new PerfilResponseDto(depois, (await this.perfisService.pessoas()).get(depois.id) ?? 0);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover um perfil que ninguém tem' })
  @ApiResponse({ status: 204, description: 'Perfil removido' })
  @ApiResponse({ status: 409, description: 'Perfil em uso; a mensagem diz por quantas pessoas' })
  async remove(
    @Req() req: HttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    const perfil = await this.perfisService.remover(user.sub, id);
    this.registrar(req, user, 'REMOVER_PERFIL', perfil.id, perfil, null);
  }

  private registrar(
    req: HttpRequest,
    autor: JwtPayload,
    acao: AuditAction,
    perfilId: string,
    antes: Perfil | null,
    depois: Perfil | null,
  ): void {
    void this.auditLogsService.log({
      usuarioId: autor.sub,
      acao,
      entidade: 'Perfil',
      entidadeId: perfilId,
      ipCliente: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
      dadosAnteriores: antes && dadosAuditados(antes),
      dadosNovos: depois && dadosAuditados(depois),
    });
  }
}
