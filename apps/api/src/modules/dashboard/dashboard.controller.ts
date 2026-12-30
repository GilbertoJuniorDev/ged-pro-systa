import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { JwtPayload, PendenciasDoDepartamentoDto } from '@ged/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ExigeDepartamento } from '../acesso/exige-departamento';
import { ExigePermissao } from '../acesso/exige-permissao';
import { DashboardService } from './dashboard.service';
import { QueryDashboardDto } from './dto/query-dashboard.dto';
import type { DashboardSummaryResponseDto } from './dto/dashboard-summary-response.dto';
import { DashboardAdminSummaryResponseDto } from './dto/dashboard-admin-summary-response.dto';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  @ExigeDepartamento()
  @ApiOperation({ summary: 'Get the dashboard summary of a departamento, with what the user sees in it' })
  @ApiResponse({ status: 200, description: 'Dashboard summary (KPIs conforme o Modo de uso) retrieved successfully' })
  @ApiResponse({ status: 400, description: 'Without the departamento' })
  @ApiResponse({ status: 403, description: 'The departamento is not one the user may work in' })
  async summary(
    @Query() { departamentoId }: QueryDashboardDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<DashboardSummaryResponseDto> {
    return this.dashboardService.getSummary(user, departamentoId);
  }

  // Antes de haver Departamento ativo: percorre os da própria pessoa, e não recebe departamento.
  @Get('pendencias')
  @ApiOperation({ summary: 'Get the pending items of each departamento of the user, for the department selection' })
  @ApiResponse({ status: 200, description: 'One line per active departamento the user can access' })
  async pendencias(@CurrentUser() user: JwtPayload): Promise<PendenciasDoDepartamentoDto[]> {
    return this.dashboardService.getPendencias(user);
  }

  @Get('admin-summary')
  // Conta, em todos os departamentos, os documentos que a pessoa vê.
  @ExigePermissao('ACESSAR_TODOS_DEPARTAMENTOS')
  @ApiOperation({ summary: 'Get admin-only dashboard summary (departments, users)' })
  @ApiResponse({ status: 200, description: 'Admin dashboard summary retrieved successfully' })
  async adminSummary(@CurrentUser() user: JwtPayload): Promise<DashboardAdminSummaryResponseDto> {
    return this.dashboardService.getAdminSummary(user);
  }
}
