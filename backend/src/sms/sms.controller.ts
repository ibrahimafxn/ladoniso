import {
  Controller,
  Get,
  Patch,
  Body,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Role } from '../common/enums/roles.enum';
import { SmsService } from './sms.service';
import { SmsSettings } from './sms-settings.schema';

@Controller('api/v1/sms')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class SmsController {
  constructor(private smsService: SmsService) {}

  @Get('logs')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  getLogs(
    @Request() req: Express.Request & { user: { ecoleId: string } },
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = Number.parseInt(limit ?? '', 10);
    const safeLimit = Number.isFinite(parsedLimit)
      ? Math.min(100, Math.max(1, parsedLimit))
      : 100;
    return this.smsService.getLogs(req.user.ecoleId, safeLimit);
  }

  @Get('settings')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  async getSettings(
    @Request() req: Express.Request & { user: { ecoleId: string } },
  ) {
    return (
      (await this.smsService.getSettings(req.user.ecoleId)) ?? {
        absenceEnabled: false,
        messageEnabled: false,
        bulletinEnabled: false,
        paiementConfirmeEnabled: false,
        paiementRetardEnabled: false,
        compteCreéEnabled: false,
        agendaJ1Enabled: false,
        senderId: 'DONISO',
      }
    );
  }

  @Patch('settings')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  updateSettings(
    @Request() req: Express.Request & { user: { ecoleId: string } },
    @Body() body: Partial<SmsSettings>,
  ) {
    return this.smsService.upsertSettings(req.user.ecoleId, body);
  }
}
