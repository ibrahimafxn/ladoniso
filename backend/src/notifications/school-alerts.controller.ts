import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsEnum, IsMongoId, Matches } from 'class-validator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Role } from '../common/enums/roles.enum';
import { SessionPresence } from '../presences/presence.schema';
import { SchoolAlertsService } from './school-alerts.service';

class AnnounceReportDto {
  @IsMongoId()
  eleveId: string;

  @Matches(/^\d{4}-\d{4}$/)
  periode: string;
}

class RemindAttendanceDto {
  @IsMongoId()
  sectionId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @IsEnum(SessionPresence)
  session: SessionPresence;
}

@Controller(['api/v1/notifications', 'api/v2/notifications'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class SchoolAlertsController {
  constructor(private readonly alerts: SchoolAlertsService) {}

  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(200)
  @Post('bulletin')
  announceReport(
    @CurrentEcole() ecoleId: string,
    @Body() dto: AnnounceReportDto,
  ) {
    return this.alerts.announceReport(ecoleId, dto.eleveId, dto.periode);
  }

  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(200)
  @Post('appel')
  remindAttendance(
    @CurrentEcole() ecoleId: string,
    @Body() dto: RemindAttendanceDto,
  ) {
    return this.alerts.remindAttendance(
      ecoleId,
      dto.sectionId,
      dto.date,
      dto.session,
    );
  }
}
