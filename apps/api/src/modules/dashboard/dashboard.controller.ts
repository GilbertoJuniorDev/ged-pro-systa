import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { JwtPayload } from '@ged/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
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
  @ApiOperation({ summary: 'Get dashboard summary scoped to the current user' })
  @ApiResponse({ status: 200, description: 'Dashboard summary (KPIs conforme o Modo de uso) retrieved successfully' })
  @ApiResponse({ status: 403, description: 'Departamento fora do acesso do usuário' })
  async summary(
    @Query() { departamentoId }: QueryDashboardDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<DashboardSummaryResponseDto> {
    return this.dashboardService.getSummary(user, departamentoId);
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
